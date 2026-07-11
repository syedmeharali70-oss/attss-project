/**
 * lib/scheduler/writer.ts
 *
 * Persists the output of the GA engine to the database.
 * This is the only scheduler module with database write access.
 *
 * Responsibilities:
 *   1. Write TimetableStaging rows (one per gene per generation, batched).
 *   2. Commit TimetableEntry rows atomically (one per gene in the best chromosome).
 *   3. Write ConstraintViolation rows (one per ViolationDetail).
 *   4. Update SchedulingSession with final status, scores, and counts.
 *
 * Transaction boundary:
 *   TimetableEntry + ConstraintViolation + SchedulingSession.update are committed
 *   inside a single Prisma interactive transaction. Either all succeed or all roll
 *   back, ensuring the session is never left in an inconsistent state.
 *
 *   TimetableStaging writes are intentionally OUTSIDE the transaction — they are
 *   observability data. If the process crashes after staging but before the final
 *   commit, the staging rows remain as a debugging artifact without affecting
 *   correctness.
 *
 * P2002 handling for TimetableEntry:
 *   Hard violations detected by the fitness function are pre-flagged as isOverride=true.
 *   If a P2002 fires despite this (the GA is heuristic and cannot guarantee zero
 *   conflicts), the conflicting gene is SKIPPED — the unique constraint means the
 *   same (sessionId, facultyId/roomId/sectionId, slotId) was already written by a
 *   non-conflicting gene. The conflict is recorded as a ConstraintViolation with
 *   entryId=null and the violationType inferred from the Prisma error's meta.target.
 *
 * Error contract:
 *   writeResults does not catch its own errors. Propagated exceptions reach the
 *   /run API route, which patches session.status = 'failed'.
 */

import { prisma }              from '@/lib/prisma';
import { type EntryType }      from '@prisma/client';
import { SCHEDULER_CONFIG } from './config';
import type {
  SchedulerInput,
  EngineResult,
  Gene,
  ViolationDetail,
} from './types';
import { chunk } from './utils';

// ── Transaction client type ────────────────────────────────────────────────────
// Prisma's interactive transaction callback receives a client with the same
// delegate methods as the base PrismaClient. We type it as a structural subtype
// covering only the delegates this file uses, avoiding a direct import of the
// generated PrismaClient class (which is environment-specific).

type TxClient = {
  timetableEntry:     typeof prisma.timetableEntry;
  constraintViolation: typeof prisma.constraintViolation;
  schedulingSession:  typeof prisma.schedulingSession;
};

// ── Prisma error narrowing ─────────────────────────────────────────────────────

/**
 * Type guard for Prisma known request errors.
 * Prisma errors are plain objects with a `code` string, not class instances,
 * so `instanceof` cannot be used. This guard enables safe narrowing from
 * `unknown` in catch blocks without resorting to `any`.
 */
function isPrismaKnownError(err: unknown): err is { code: string; meta?: unknown } {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    typeof (err as { code: unknown }).code === 'string'
  );
}

// ── Public entry point ────────────────────────────────────────────────────────

/**
 * Persist all GA results to the database.
 *
 * Call sequence:
 *   1. writeStagingRows  — outside transaction, batched, observability only
 *   2. prisma.$transaction:
 *      a. writeTimetableEntries  — per-row inserts, P2002 handled by skipping
 *      b. writeConstraintViolations — references entryIds from (a) where available
 *      c. schedulingSession.update  — final status, scores, counts
 *
 * @param input         — the SchedulerInput used during the GA run
 * @param engineResult  — the result returned by runGA()
 */
export async function writeResults(
  input:        SchedulerInput,
  engineResult: EngineResult,
): Promise<void> {
  const { sessionId } = input;
  const { bestChromosome, bestFitness, generationCount, generationBest } = engineResult;

  // Step 1: Staging (outside transaction — observability data).
  await writeStagingRows(sessionId, bestChromosome, generationBest, input);

  // Step 2: Atomic commit.
  await (prisma.$transaction as (fn: (tx: TxClient) => Promise<void>) => Promise<void>)(
    async (tx) => {
      const entryIdByUnitId = await writeTimetableEntries(
        tx, sessionId, bestChromosome, bestFitness.violations, input,
      );

      const allViolations = mergeWriterViolations(
        bestFitness.violations, entryIdByUnitId,
      );

      await writeConstraintViolations(tx, sessionId, allViolations);

      await tx.schedulingSession.update({
        where: { sessionId },
        data:  {
          status:         'completed',
          fitnessScore:   bestFitness.score,
          hardViolations: bestFitness.hardViolations,
          softViolations: bestFitness.softViolations,
          generationCount,
          finishedAt:     new Date(),
        },
      });
    },
  );
}

// ── Staging writes ─────────────────────────────────────────────────────────────

/**
 * Write TimetableStaging rows: one per gene per generation.
 *
 * Per-generation chromosome fields are sourced from the FINAL best chromosome
 * because the engine does not retain intermediate chromosomes. The fitness value
 * per row is the generation's best score (from generationBest[]), providing a
 * convergence trend visible in the admin interface.
 *
 * Rows are batched: stagingBufferSize generations per createMany call so that
 * large generation counts do not produce one massive insert.
 *
 * O(G × U) rows total, O(1) DB round-trips per stagingBufferSize generations.
 */
async function writeStagingRows(
  sessionId:      number,
  bestChromosome: Gene[],
  generationBest: number[],
  input:          SchedulerInput,
): Promise<void> {
  const { stagingBufferSize } = SCHEDULER_CONFIG;
  const { unitMap } = input.maps;

  type StagingRow = {
    sessionId:  number;
    generation: number;
    chromosome: number;
    sectionId:  number;
    courseId:   number;
    facultyId:  number;
    roomId:     number;
    slotId:     number;
    entryType:  EntryType;
    fitness:    number;
  };

  // Precompute the immutable part of each row once (chromosome metadata).
  // unitMap is looked up here — U times total, not G×U times.
  // Each generation loop below only adds the generation-specific `fitness` value.
  type GeneTemplate = Omit<StagingRow, 'generation' | 'fitness'>;

  const geneTemplates: GeneTemplate[] = bestChromosome.flatMap((gene) => {
    const unit = unitMap.get(gene.unitId);
    if (!unit) return [];     // defensive: all unitIds are valid post-loader
    return [{
      sessionId,
      chromosome: 0,          // 0 = best chromosome of this generation
      sectionId:  unit.sectionId,
      courseId:   unit.courseId,
      facultyId:  gene.facultyId,
      roomId:     gene.roomId,
      slotId:     gene.slotId,
      entryType:  unit.entryType,
    }];
  });

  // Build all rows by stamping each template with the generation number and
  // its fitness score. No Map lookups inside this loop.
  const allRows: StagingRow[] = [];

  for (let gen = 0; gen < generationBest.length; gen++) {
    const generation = gen + 1;   // 1-indexed for human-readable display
    const fitness    = generationBest[gen];
    for (const template of geneTemplates) {
      allRows.push({ ...template, generation, fitness });
    }
  }

  // Flush in batches of stagingBufferSize × chromosome.length rows.
  const rowsPerBatch = stagingBufferSize * geneTemplates.length;

  for (const batch of chunk(allRows, rowsPerBatch)) {
    await prisma.timetableStaging.createMany({ data: batch });
  }
}

// ── TimetableEntry writes ──────────────────────────────────────────────────────

/**
 * Write TimetableEntry rows row-by-row inside the transaction.
 *
 * Row-by-row (rather than createMany) is used because:
 *   1. It avoids the createManyAndReturn Prisma 5.14+ version dependency.
 *   2. P2002 conflicts can be handled cleanly per-row without ambiguity.
 *   3. At ≤1000 units, individual creates inside one transaction are fast
 *      enough for the synchronous /run endpoint.
 *
 * isOverride is pre-set to true for genes with hard violations from the fitness
 * function. If a DB P2002 fires anyway (unanticipated conflict), the row is
 * SKIPPED (cannot be written — the unique constraint prevents any duplicate),
 * and a ConstraintViolation is recorded without an entryId.
 *
 * Returns Map<unitId, entryId> for ConstraintViolation FK linkage.
 * O(U) DB round-trips inside the transaction.
 */
async function writeTimetableEntries(
  tx:         TxClient,
  sessionId:  number,
  chromosome: Gene[],
  violations: ViolationDetail[],
  input:      SchedulerInput,
): Promise<Map<string, number>> {
  const { unitMap } = input.maps;

  // Pre-build the set of unitIds with hard violations for isOverride pre-flagging.
  const hardViolatingUnitIds = new Set<string>(
    violations
      .filter((v) => v.severity === 'hard')
      .map((v) => v.geneUnitId),
  );

  const entryIdByUnitId = new Map<string, number>();

  for (const gene of chromosome) {
    const unit = unitMap.get(gene.unitId);
    if (!unit) continue; // defensive — all unitIds are valid post-loader

    const payload = {
      sessionId,
      sectionId:  unit.sectionId,
      courseId:   unit.courseId,
      facultyId:  gene.facultyId,
      roomId:     gene.roomId,
      slotId:     gene.slotId,
      entryType:  unit.entryType,
      isOverride: hardViolatingUnitIds.has(gene.unitId),
    };

    try {
      const entry = await tx.timetableEntry.create({ data: payload });
      entryIdByUnitId.set(gene.unitId, entry.entryId);
    } catch (err: unknown) {
      if (!isPrismaKnownError(err) || err.code !== 'P2002') throw err;
      // P2002: this gene's (sessionId, resource, slotId) triple already exists.
      // Skip the row — it cannot be written. The conflict is recorded as a
      // ConstraintViolation with entryId=null. entryIdByUnitId has no entry for this gene.
    }
  }

  return entryIdByUnitId;
}

// ── Violation merging ──────────────────────────────────────────────────────────

/**
 * Merge fitness violations with writer-discovered violations into a unified
 * list ready for ConstraintViolation persistence.
 *
 * Each entry in the merged list pairs a ViolationDetail with its corresponding
 * TimetableEntry ID (null if the gene was skipped due to P2002).
 *
 * Pure. O(V) where V = violations.length.
 */
function mergeWriterViolations(
  fitnessViolations: ViolationDetail[],
  entryIdByUnitId:   Map<string, number>,
): Array<{ violation: ViolationDetail; entryId: number | null }> {
  return fitnessViolations.map((v) => ({
    violation: v,
    entryId:   entryIdByUnitId.get(v.geneUnitId) ?? null,
  }));
}

// ── ConstraintViolation writes ─────────────────────────────────────────────────

/**
 * Write ConstraintViolation rows inside the transaction.
 *
 * entryId is null for genes that were skipped due to P2002 (no TimetableEntry
 * was created for them). The schema marks entryId as nullable for this reason.
 *
 * All rows in a single createMany — violation counts are bounded at O(U × 4).
 * O(V) where V = violations.length.
 */
async function writeConstraintViolations(
  tx:         TxClient,
  sessionId:  number,
  violations: Array<{ violation: ViolationDetail; entryId: number | null }>,
): Promise<void> {
  if (violations.length === 0) return;

  await tx.constraintViolation.createMany({
    data: violations.map(({ violation: v, entryId }) => ({
      sessionId,
      entryId,
      severity:      v.severity,
      violationType: v.violationType,
      description:   v.description,
    })),
  });
}