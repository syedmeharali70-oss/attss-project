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
 * Write TimetableEntry rows via a single bulk insert plus a single
 * tuple-scoped follow-up read, instead of one create() per gene.
 *
 * Previously this was a for-loop of individual tx.timetableEntry.create()
 * calls — O(U) sequential DB round-trips inside the transaction, which is
 * what caused P2028 "Transaction already closed" once U grew large enough
 * that the round-trip total exceeded the transaction's timeout. This was a
 * genuine performance bottleneck, not a correctness bug — the unconditional
 * per-row design paid O(U) round-trips on every single run, not just when
 * conflicts occurred.
 *
 * Fixed shape: one createMany({ skipDuplicates: true }), then one findMany()
 * to recover the entryIds createMany doesn't return. O(1) round-trips
 * regardless of U.
 *
 * createManyAndReturn() would remove the follow-up read entirely, but it is
 * not an option here — verified against Prisma's own documentation and the
 * 5.22.0 release notes that this is not a version gap: createManyAndReturn
 * has never supported MySQL, only PostgreSQL, CockroachDB, and SQLite.
 *
 * Correctness of the follow-up read depends on no pre-existing
 * TimetableEntry rows already existing for this session — true today under
 * the current session-lifecycle rules (a session with committed entries
 * cannot currently be rerun), but that is an invariant enforced elsewhere
 * in the codebase, not by this function. Rather than silently trusting it
 * forever, this function verifies it directly and fails loudly if it's
 * ever violated: findFirst() checks for any existing row for this
 * sessionId before inserting anything. If found, throws immediately with
 * a clear error rather than silently mixing stale rows into the mapping
 * below. A session reaching this state indicates a bug elsewhere
 * (something reran a session that already has persisted results), and
 * that bug should surface as an obvious failure, not as quietly wrong
 * entryId assignments. With that precondition established, the follow-up
 * read is scoped by sessionId alone — every row matching it genuinely
 * belongs to this call, since nothing else can write TimetableEntry rows
 * for this session concurrently (same transaction, CAS-exclusive claim).
 *
 * skipDuplicates is MySQL's INSERT IGNORE, which processes rows in the
 * exact order given and skips later duplicates against earlier rows in the
 * same statement — payloads are built in chromosome order, so "first gene
 * wins" is preserved exactly as it was in the sequential version.
 *
 * Rows are matched back to genes by the FULL payload tuple rather than a
 * guessed subset of fields — this doesn't need to know which exact fields
 * the DB's unique constraint covers to be correct. If multiple genes
 * produce the IDENTICAL full tuple, skipDuplicates only ever allows one
 * row for that tuple to exist. The mapping is consume-once — Map<tupleKey,
 * entryId[]> — so when several genes share a tuple, only the first of them
 * (in chromosome order) shifts the available entryId and claims the row;
 * every later gene with that same tuple finds an empty bucket and
 * correctly gets entryId=null, identical to what a P2002 on that later
 * gene would have produced under the previous row-by-row implementation.
 *
 * isOverride pre-flagging (hard violations from the fitness function) is
 * unchanged. A gene whose row was skipped still has isOverride computed
 * and still ends up with entryId=null in the returned map — the same
 * outcome as before, just reached without paying for a per-row exception.
 *
 * Returns Map<unitId, entryId> for ConstraintViolation FK linkage — same
 * contract as before; genes with no surviving row are simply absent from
 * the map, exactly as they were when skipped via P2002.
 */
async function writeTimetableEntries(
  tx:         TxClient,
  sessionId:  number,
  chromosome: Gene[],
  violations: ViolationDetail[],
  input:      SchedulerInput,
): Promise<Map<string, number>> {
  const { unitMap } = input.maps;

  // Precondition: this session must have zero existing TimetableEntry rows.
  // findFirst() rather than count() — existence is all that's needed, and
  // this stops at the first match instead of scanning the whole table.
  // If this ever fires, something reran a session that already has
  // persisted results — a bug elsewhere, not something to silently work
  // around here.
  const existing = await tx.timetableEntry.findFirst({
    where:  { sessionId },
    select: { entryId: true },
  });
  if (existing) {
    throw new Error(
      `writeTimetableEntries: session #${sessionId} already contains ` +
      `timetable entries (found entryId ${existing.entryId}). A session ` +
      `with persisted results must not be rerun.`,
    );
  }

  // Pre-build the set of unitIds with hard violations for isOverride pre-flagging.
  const hardViolatingUnitIds = new Set<string>(
    violations
      .filter((v) => v.severity === 'hard')
      .map((v) => v.geneUnitId),
  );

  type EntryPayload = {
    sessionId:    number;
    sectionId:    number;
    courseId:     number;
    facultyId:    number;
    roomId:       number;
    slotId:       number;
    entryType:    EntryType;
    isOverride:   boolean;
    // Snapshot of the TRUE session duration at write time — see the schema
    // comment on TimetableEntry.durationMins. slotId alone (the starting
    // atomic slot) is no longer sufficient for a consumer to know how long
    // this session actually runs.
    durationMins: number;
  };

  // Build payloads in chromosome order, skipping genes with no resolvable
  // unit exactly as the original loop's `if (!unit) continue;` did.
  // geneIndices[j] and payloads[j] stay aligned (built together, same j),
  // so iterating j later walks genes in the same order chromosome does.
  const geneIndices: number[] = [];
  const payloads:    EntryPayload[] = [];

  for (let i = 0; i < chromosome.length; i++) {
    const gene = chromosome[i];
    const unit = unitMap.get(gene.unitId);
    if (!unit) continue; // defensive — all unitIds are valid post-loader

    geneIndices.push(i);
    payloads.push({
      sessionId,
      sectionId:    unit.sectionId,
      courseId:     unit.courseId,
      facultyId:    gene.facultyId,
      roomId:       gene.roomId,
      slotId:       gene.slotId,
      entryType:    unit.entryType,
      isOverride:   hardViolatingUnitIds.has(gene.unitId),
      durationMins: unit.durationMins,
    });
  }

  // Bulk insert. Conflicting rows are silently omitted rather than
  // aborting the whole batch or throwing per row.
  await tx.timetableEntry.createMany({
    data:           payloads,
    skipDuplicates: true,
  });

  // Follow-up read to recover entryIds. The precondition check above
  // already guarantees no pre-existing rows for this session, and nothing
  // else can write TimetableEntry rows for this session concurrently
  // (same transaction, CAS-exclusive claim) — so every row matching
  // sessionId here genuinely belongs to this createMany call. Scoping by
  // sessionId alone is both correct and avoids an OR clause with one
  // condition per payload, which would grow with chromosome size.
  const insertedRows = await tx.timetableEntry.findMany({
    where:  { sessionId },
    select: {
      entryId:   true,
      sectionId: true,
      courseId:  true,
      facultyId: true,
      roomId:    true,
      slotId:    true,
      entryType: true,
    },
  });

  const tupleKey = (r: {
    sectionId: number; courseId: number; facultyId: number;
    roomId:    number; slotId:   number; entryType: EntryType;
  }) => `${r.sectionId}:${r.courseId}:${r.facultyId}:${r.roomId}:${r.slotId}:${r.entryType}`;

  // Consume-once: bucket of available entryIds per tuple. A tuple shared
  // by multiple genes can only ever have one entry here (skipDuplicates
  // guarantees at most one row per colliding tuple exists), so the FIRST
  // gene (in chromosome order) to look up that tuple below claims it.
  const entryIdsByTuple = new Map<string, number[]>();
  for (const row of insertedRows) {
    const key = tupleKey(row);
    const bucket = entryIdsByTuple.get(key);
    if (bucket) bucket.push(row.entryId);
    else entryIdsByTuple.set(key, [row.entryId]);
  }

  const entryIdByUnitId = new Map<string, number>();

  for (let j = 0; j < geneIndices.length; j++) {
    const gene    = chromosome[geneIndices[j]];
    const payload = payloads[j];
    const bucket  = entryIdsByTuple.get(tupleKey(payload));

    if (bucket && bucket.length > 0) {
      entryIdByUnitId.set(gene.unitId, bucket.shift()!);
    }
    // else: no surviving row for this gene's tuple — either it was the
    // later of a colliding pair (skipDuplicates omitted it) or, for a
    // constraint narrower than the full tuple, its own row specifically
    // conflicted with a different gene's row. Either way, entryIdByUnitId
    // has no entry for it — identical to a P2002-skip outcome before.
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
      geneSnapshot:  v.geneSnapshot ?? undefined,
    })),
  });
}