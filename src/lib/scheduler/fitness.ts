/**
 * lib/scheduler/fitness.ts
 *
 * The sole chromosome-scoring function for the AUTTSS timetable generator.
 *
 * Architecture rules:
 *   - engine.ts calls ONLY evaluateFitness() — never constraint helpers directly.
 *   - Constraint detection lives in constraints.ts; scoring lives here.
 *   - All penalty values come from SCHEDULER_CONFIG; none are hardcoded.
 *   - All soft weights come from input.maps.softWeights; missing keys default to 0.
 *   - SchedulerInput is never mutated.
 *
 * Fitness formula (lower = better, 0 = perfect):
 *   score = (hardViolationCount × hardViolationPenalty)
 *           + Σ (softViolationWeight × softPenaltyScale)
 *           − Σ (preferredSlotBonus)
 *
 * Dominance invariant preserved by SCHEDULER_CONFIG:
 *   hardViolationPenalty (800_000_000) > max possible soft total
 *   (softPenaltyScale × maxWeight × 4 × maxUnits = 1_000 × 100 × 4 × 1_000 = 400_000_000)
 *
 * Unit map passed in as a parameter (not rebuilt here) because the engine
 * constructs it once and reuses it across all fitness evaluations in a run.
 */

import { SCHEDULER_CONFIG } from './config';
import type {
  Chromosome,
  SchedulerInput,
  FitnessResult,
  ViolationDetail,
  SchedulableUnit,
} from './types';
import {
  V,
  checkDoubleBookings,
  checkFacultyUnavailability,
  checkPreferredSlots,
  checkConsecutiveFacultySessions,
  checkConsecutiveSectionSessions,
  checkFacultyWorkloadExceeded,
  checkCourseCapExceeded,
  checkHintAdherence,
} from './constraints';

// ── Main fitness function ────────────────────────────────────────────────────

/**
 * Evaluate one chromosome and return a FitnessResult.
 *
 * @param chromosome — the candidate timetable to evaluate
 * @param input      — the full scheduler input (immutable)
 * @param unitMap    — from input.maps.unitMap (built once by loader.ts)
 * @param detailed   — when false (default), violations[] is always empty and no
 *                     ViolationDetail objects or description strings are allocated.
 *                     Set to true only for the final winning chromosome so that
 *                     writer.ts has a complete violation list to persist.
 *
 * Scoring behaviour is identical regardless of the detailed flag.
 * score, hardViolations, and softViolations are always computed.
 *
 * Complexity: O(genes × avg_sessions_per_resource) dominated by consecutive checks.
 * All other checks are O(genes).
 */
export function evaluateFitness(
  chromosome: Chromosome,
  input:      SchedulerInput,
  unitMap:    Map<string, SchedulableUnit>,
  detailed    = false,
): FitnessResult {
  const { maps } = input;
  const { softWeights } = maps;
  const {
    hardViolationPenalty,
    softPenaltyScale,
  } = SCHEDULER_CONFIG;

  const allViolations: ViolationDetail[] = [];
  let hardCount = 0;
  let softCount = 0;
  let score     = 0;

  // ── Defensive integrity check ────────────────────────────────────────────
  // Detect genes with invalid unitId (not in unitMap) or invalid slotId (not in
  // slotById). These should never occur if the engine uses slotsByDuration correctly,
  // but a bug in the engine could produce them. Without this check, such genes
  // would be silently skipped by every constraint function, producing an incorrect
  // (too-low) fitness score and masking the bug. One hard penalty per invalid gene
  // ensures the chromosome is correctly penalised and the problem is surfaced.
  // O(genes): two Map.get calls per gene.

  for (const gene of chromosome) {
    const unitMissing = !unitMap.has(gene.unitId);
    const slotMissing = !maps.slotById.has(gene.slotId);
    if (unitMissing || slotMissing) {
      hardCount++;
      score += hardViolationPenalty;
      if (detailed) {
        allViolations.push({
          severity:      'hard',
          violationType: 'INVALID_GENE',
          description:   unitMissing
            ? `Gene references unknown unitId "${gene.unitId}"`
            : `Gene "${gene.unitId}" references unknown slotId ${gene.slotId}`,
          geneUnitId:    gene.unitId,
        });
      }
    }
  }

  // ── Hard constraint 1 + 2 + 3: Double-bookings ──────────────────────────
  // O(genes): one pass to build slotId-per-resource collision lists.

  const doubleBookingViolations = checkDoubleBookings(
    chromosome,
    unitMap,
    maps.slotById,
    maps.windowByStartAndDuration,
  );

  for (const v of doubleBookingViolations) {
    if (detailed) allViolations.push(v);
    hardCount++;
    score += hardViolationPenalty;
  }

  // ── Hard constraint 4: Faculty unavailability ────────────────────────────
  // O(genes): one map lookup per gene.

  const unavailableViolations = checkFacultyUnavailability(
    chromosome,
    maps.facultyAvailabilityMap,
    maps.slotById,
    unitMap,
    maps.windowByStartAndDuration,
  );

  for (const v of unavailableViolations) {
    if (detailed) allViolations.push(v);
    hardCount++;
    score += hardViolationPenalty;
  }

  // ── Hard constraint 5: Faculty workload (maxWeeklyHours) exceeded ────────
  // O(genes): total minutes accumulated per faculty in one pass. Moved from
  // a soft, weight-gated constraint to a hard one — a faculty member's
  // configured cap may never be exceeded, matching the requirement
  // "assigned weekly teaching hours <= maxWeeklyHours". Always evaluated,
  // not gated behind a configurable weight, the same way the other four
  // hard constraints above are.

  const workloadViolations = checkFacultyWorkloadExceeded(
    chromosome,
    unitMap,
    maps.slotById,
    maps.effectiveWorkload,
  );

  for (const v of workloadViolations) {
    if (detailed) allViolations.push(v);
    hardCount++;
    score += hardViolationPenalty;
  }

  // ── Soft constraint: preferred availability (bonus) ──────────────────────
  // Genes placed in a 'preferred' slot reduce the score (lower = better).
  // O(genes): one map lookup per gene.

  const preferredWeight = softWeights.get(V.PREFER_AVAILABLE_SLOT) ?? 0;
  if (preferredWeight > 0) {
    const preferred = checkPreferredSlots(chromosome, maps.facultyAvailabilityMap);
    for (const _p of preferred) {
      // Bonus: subtract from score. Capped to zero at the formula level —
      // a chromosome cannot score below 0 through bonuses alone.
      score -= preferredWeight * softPenaltyScale;
    }
    // Preferred placements are not violations; never push to allViolations.
  }

  // ── Soft constraint: consecutive faculty sessions ────────────────────────
  // O(genes × avg_sessions_per_faculty).

  const consecutiveFacultyWeight = softWeights.get(V.AVOID_CONSECUTIVE_FACULTY) ?? 0;
  if (consecutiveFacultyWeight > 0) {
    const consecutiveFacultyViolations = checkConsecutiveFacultySessions(
      chromosome,
      maps.slotById,
    );
    for (const v of consecutiveFacultyViolations) {
      if (detailed) allViolations.push(v);
      softCount++;
      score += consecutiveFacultyWeight * softPenaltyScale;
    }
  }

  // ── Soft constraint: consecutive section sessions ────────────────────────
  // O(genes × avg_sessions_per_section).

  const consecutiveSectionWeight = softWeights.get(V.AVOID_CONSECUTIVE_SECTION) ?? 0;
  if (consecutiveSectionWeight > 0) {
    const consecutiveSectionViolations = checkConsecutiveSectionSessions(
      chromosome,
      unitMap,
      maps.slotById,
    );
    for (const v of consecutiveSectionViolations) {
      if (detailed) allViolations.push(v);
      softCount++;
      score += consecutiveSectionWeight * softPenaltyScale;
    }
  }

  // ── Soft constraint: faculty course cap exceeded ─────────────────────────
  // O(genes): distinct courses per faculty accumulated in one pass.

  const courseCapWeight = softWeights.get(V.RESPECT_COURSE_CAP) ?? 0;
  if (courseCapWeight > 0) {
    const courseCapViolations = checkCourseCapExceeded(
      chromosome,
      unitMap,
      maps.effectiveWorkload,
    );
    for (const v of courseCapViolations) {
      if (detailed) allViolations.push(v);
      softCount++;
      score += courseCapWeight * softPenaltyScale;
    }
  }

  // ── Soft constraint: hint adherence ─────────────────────────────────────
  // O(genes): one comparison per gene per hint type.

  const facultyHintWeight = softWeights.get(V.RESPECT_FACULTY_HINT) ?? 0;
  const roomHintWeight    = softWeights.get(V.RESPECT_ROOM_HINT) ?? 0;

  if (facultyHintWeight > 0 || roomHintWeight > 0) {
    const hintViolations = checkHintAdherence(chromosome, unitMap);
    for (const v of hintViolations) {
      const weight = v.violationType === V.RESPECT_FACULTY_HINT
        ? facultyHintWeight
        : roomHintWeight;
      if (weight > 0) {
        if (detailed) allViolations.push(v);
        softCount++;
        score += weight * softPenaltyScale;
      }
    }
  }

  // ── Floor score at 0 ─────────────────────────────────────────────────────
  // A chromosome with many preferred slots cannot score below 0.
  // Fitness 0 means perfect: no violations, no room to improve.

  if (score < 0) score = 0;

  return {
    score,
    hardViolations: hardCount,
    softViolations: softCount,
    violations:     allViolations,
  };
}