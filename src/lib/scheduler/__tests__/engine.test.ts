import { describe, it, expect } from 'vitest';
import { singlePointCrossover, mutateChromosome, repairChromosome } from '../engine';
import { checkDoubleBookings } from '../constraints';
import type { Gene } from '../types';
import { buildSchedulerInput, makeUnit, SLOT_A, SLOT_B } from './fixtures';

// Position invariant: chromosome[i].unitId === input.units[i].id must hold
// after any operation. This is what makes every O(1) chromosome[i] <->
// units[i] lookup throughout the engine safe.

describe('position invariant', () => {
  const units = Array.from({ length: 5 }, (_, i) =>
    makeUnit({ id: `u${i}`, courseId: i + 1, sectionId: i + 1 }),
  );
  const input = buildSchedulerInput({ units, facultyIds: [1, 2, 3], roomIds: [1, 2, 3] });

  // Two hand-built parents, both already respecting the invariant (as any
  // real chromosome must), with different resource assignments so crossover
  // and mutation have something to actually combine/change.
  const parentA: Gene[] = units.map((u, i) => ({
    unitId: u.id, facultyId: (i % 3) + 1, roomId: (i % 3) + 1, slotId: SLOT_A,
  }));
  const parentB: Gene[] = units.map((u, i) => ({
    unitId: u.id, facultyId: ((i + 1) % 3) + 1, roomId: ((i + 1) % 3) + 1, slotId: SLOT_B,
  }));

  it('survives single-point crossover', () => {
    const child = singlePointCrossover(parentA, parentB);

    expect(child).toHaveLength(units.length);
    units.forEach((u, i) => expect(child[i].unitId).toBe(u.id));
  });

  it('survives mutation (every gene forced to mutate)', () => {
    const mutated = mutateChromosome(parentA, input.units, input.maps, 1.0);

    expect(mutated).toHaveLength(units.length);
    units.forEach((u, i) => expect(mutated[i].unitId).toBe(u.id));

    // Confirm mutation actually ran (not a silent no-op) — with rate=1.0
    // every gene is replaced by a fresh random draw, so at least one of the
    // five genes' resource assignment should differ from the parent's.
    const changedSomething = mutated.some(
      (g, i) =>
        g.facultyId !== parentA[i].facultyId ||
        g.roomId !== parentA[i].roomId ||
        g.slotId !== parentA[i].slotId,
    );
    expect(changedSomething).toBe(true);
  });
});

// Repair operator: given a chromosome with a known, deliberate conflict,
// repairChromosome must actually resolve it — not just move it elsewhere.

describe('repairChromosome', () => {
  it('resolves a deliberate faculty double-booking between two units', () => {
    const unitR1 = makeUnit({ id: 'r1', courseId: 1, sectionId: 1 });
    const unitR2 = makeUnit({ id: 'r2', courseId: 2, sectionId: 2 });
    const input = buildSchedulerInput({
      units: [unitR1, unitR2],
      facultyIds: [1, 2, 3],
      roomIds: [1, 2, 3],
    });

    // Same faculty, same slot, different rooms/sections — a pure faculty
    // double-booking with nothing else wrong.
    const conflicting: Gene[] = [
      { unitId: 'r1', facultyId: 1, roomId: 1, slotId: SLOT_A },
      { unitId: 'r2', facultyId: 1, roomId: 2, slotId: SLOT_A },
    ];

    // Sanity: confirm the conflict is real before repair runs. (Not
    // asserting an exact count here: checkDoubleBookings registers a gene
    // under every atomic slot its window spans, so a single logical
    // double-booking over a 2-atomic-slot window legitimately produces
    // multiple ViolationDetail records — that's real, correct behavior,
    // not something this test needs to pin down.)
    const before = checkDoubleBookings(
      conflicting, input.maps.unitMap, input.maps.slotById, input.maps.windowByStartAndDuration,
    );
    expect(before.filter((v) => v.violationType === 'FACULTY_DOUBLE_BOOKING').length).toBeGreaterThan(0);

    const repaired = repairChromosome(conflicting, input);

    // Position invariant preserved through repair.
    expect(repaired).toHaveLength(2);
    expect(repaired[0].unitId).toBe('r1');
    expect(repaired[1].unitId).toBe('r2');

    // The conflict is actually gone — not just moved to a different pair.
    // (There are only these two units in this chromosome, so "zero
    // double-booking violations remain" directly proves resolution, not
    // relocation.)
    const after = checkDoubleBookings(
      repaired, input.maps.unitMap, input.maps.slotById, input.maps.windowByStartAndDuration,
    );
    expect(after).toHaveLength(0);
  });

  it('leaves an already-conflict-free chromosome untouched', () => {
    const unitR1 = makeUnit({ id: 'r1', courseId: 1, sectionId: 1 });
    const unitR2 = makeUnit({ id: 'r2', courseId: 2, sectionId: 2 });
    const input = buildSchedulerInput({ units: [unitR1, unitR2] });

    const clean: Gene[] = [
      { unitId: 'r1', facultyId: 1, roomId: 1, slotId: SLOT_A },
      { unitId: 'r2', facultyId: 2, roomId: 2, slotId: SLOT_B },
    ];

    const repaired = repairChromosome(clean, input);

    // repairChromosome returns the SAME array reference when there is
    // nothing to repair (see its early return) — not just equal values.
    expect(repaired).toBe(clean);
  });
});
