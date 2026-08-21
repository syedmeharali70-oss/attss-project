import { describe, it, expect } from 'vitest';
import { evaluateFitness } from '../fitness';
import { SCHEDULER_CONFIG } from '../config';
import type { Gene } from '../types';
import { buildSchedulerInput, makeUnit, SLOT_A, SLOT_B, SLOT_C } from './fixtures';

// The single most important property of the whole system: a chromosome with
// even one hard violation must ALWAYS score worse (higher — lower is better
// here) than a chromosome with zero hard violations, no matter how bad the
// zero-hard chromosome's soft-constraint quality is. This is what makes the
// "guaranteed conflict-free" claim actually true, rather than just "usually
// true once soft weights are small enough."

describe('dominance invariant: hardViolationPenalty > any achievable soft total', () => {
  it('config constants satisfy the documented worst-case inequality', () => {
    // Mirrors the exact derivation documented in config.ts and CLAUDE.md:
    //   max total soft = softPenaltyScale * maxWeight(100) * 4 * maxUnits(1000)
    // This is a static sanity check on the constants themselves — if someone
    // changes hardViolationPenalty, softPenaltyScale, or the Zod weight
    // ceiling without re-deriving this, this assertion catches it directly.
    const maxWeight = 100;
    const maxViolationsPerUnit = 4;
    const maxUnits = 1000;
    const worstCaseSoftTotal =
      SCHEDULER_CONFIG.softPenaltyScale * maxWeight * maxViolationsPerUnit * maxUnits;

    expect(SCHEDULER_CONFIG.hardViolationPenalty).toBeGreaterThan(worstCaseSoftTotal);
  });

  it('ranks a zero-hard/poor-soft chromosome as strictly better than a one-hard/perfect-soft chromosome', () => {
    // ── Chromosome A: zero hard violations, deliberately poor soft score ──
    // Three units, one faculty, three distinct courses (exceeds a
    // maxCoursesPerSem cap of 1), every hint deliberately missed, all at
    // max weight (100). No overlapping placements anywhere, so zero hard
    // violations of any kind.
    const unitA1 = makeUnit({ id: 'a1', courseId: 1, sectionId: 1, hintFacultyId: 9, hintRoomId: 9 });
    const unitA2 = makeUnit({ id: 'a2', courseId: 2, sectionId: 2, hintFacultyId: 9, hintRoomId: 9 });
    const unitA3 = makeUnit({ id: 'a3', courseId: 3, sectionId: 3, hintFacultyId: 9, hintRoomId: 9 });

    const inputA = buildSchedulerInput({
      units: [unitA1, unitA2, unitA3],
      facultyIds: [1, 9], // faculty 1 places the units; faculty 9 is only the (unmatched) hint target
      effectiveWorkloadOverrides: { 1: { maxCoursesPerSem: 1 } },
      softWeights: {
        respect_faculty_hint: 100,
        respect_room_hint:    100,
        respect_course_cap:   100,
      },
    });

    // Same faculty (1) for all three, so each must land in a different
    // non-overlapping window (SLOT_A/SLOT_B/SLOT_C) — otherwise this would
    // also trigger FACULTY_DOUBLE_BOOKING, which is not what this half of
    // the test is exercising.
    const genesA: Gene[] = [
      { unitId: 'a1', facultyId: 1, roomId: 1, slotId: SLOT_A },
      { unitId: 'a2', facultyId: 1, roomId: 2, slotId: SLOT_B },
      { unitId: 'a3', facultyId: 1, roomId: 3, slotId: SLOT_C },
    ];

    const resultA = evaluateFitness(genesA, inputA, inputA.maps.unitMap, true);

    // ── Chromosome B: exactly one hard violation, perfect soft score ──
    const unitB = makeUnit({ id: 'b1', courseId: 10, sectionId: 10 }); // no hints set -> can't miss them
    const inputB = buildSchedulerInput({
      units: [unitB],
      facultyAvailability: [{ facultyId: 1, slotId: SLOT_A, type: 'unavailable' }],
      softWeights: {
        respect_faculty_hint: 100,
        respect_room_hint:    100,
        respect_course_cap:   100,
      },
    });

    const genesB: Gene[] = [{ unitId: 'b1', facultyId: 1, roomId: 1, slotId: SLOT_A }];
    const resultB = evaluateFitness(genesB, inputB, inputB.maps.unitMap, true);

    // Sanity on the scenario itself before asserting the invariant.
    expect(resultA.hardViolations).toBe(0);
    expect(resultA.softViolations).toBeGreaterThan(0);
    expect(resultA.score).toBeGreaterThan(0);

    expect(resultB.hardViolations).toBe(1);
    expect(resultB.softViolations).toBe(0);

    // The actual invariant: one hard violation outscores (is worse than)
    // a chromosome with several max-weight soft violations and zero hard.
    expect(resultB.score).toBeGreaterThan(resultA.score);
  });
});
