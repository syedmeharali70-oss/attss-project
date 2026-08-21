import { describe, it, expect } from 'vitest';
import {
  checkDoubleBookings,
  checkFacultyUnavailability,
  checkFacultyWorkloadExceeded,
} from '../constraints';
import { evaluateFitness } from '../fitness';
import type { Gene } from '../types';
import { buildSchedulerInput, makeUnit, SLOT_A, SLOT_B } from './fixtures';

// Hard constraints actually enforced in constraints.ts, per its own V object
// and the check functions that exist (not assumed from names elsewhere):
//   checkDoubleBookings            -> FACULTY_DOUBLE_BOOKING, ROOM_DOUBLE_BOOKING, SECTION_DOUBLE_BOOKING
//   checkFacultyUnavailability     -> FACULTY_UNAVAILABLE
//   checkFacultyWorkloadExceeded   -> FACULTY_WORKLOAD_EXCEEDED
// INVALID_GENE is also a HardConstraintName, but it's a defensive integrity
// check inline in fitness.ts (unknown unitId/slotId) — not a domain
// constraint enforced by constraints.ts, so it isn't covered here.

describe('FACULTY_DOUBLE_BOOKING', () => {
  it('is detected when two genes share the same faculty and slot', () => {
    const unitA = makeUnit({ id: 'u1', courseId: 1, sectionId: 1 });
    const unitB = makeUnit({ id: 'u2', courseId: 2, sectionId: 2 }); // different section
    const input = buildSchedulerInput({ units: [unitA, unitB] });

    const genes: Gene[] = [
      { unitId: 'u1', facultyId: 1, roomId: 1, slotId: SLOT_A },
      { unitId: 'u2', facultyId: 1, roomId: 2, slotId: SLOT_A }, // same faculty, same slot, different room
    ];

    const violations = checkDoubleBookings(genes, input.maps.unitMap, input.maps.slotById, input.maps.windowByStartAndDuration);
    const facultyViolations = violations.filter((v) => v.violationType === 'FACULTY_DOUBLE_BOOKING');

    expect(facultyViolations.length).toBeGreaterThan(0);
    expect(new Set(facultyViolations.map((v) => v.geneUnitId))).toEqual(new Set(['u1', 'u2']));
    // No incidental room/section conflict — rooms and sections differ.
    expect(violations.some((v) => v.violationType === 'ROOM_DOUBLE_BOOKING')).toBe(false);
    expect(violations.some((v) => v.violationType === 'SECTION_DOUBLE_BOOKING')).toBe(false);
  });
});

describe('ROOM_DOUBLE_BOOKING', () => {
  it('is detected when two genes share the same room and slot', () => {
    const unitA = makeUnit({ id: 'u1', courseId: 1, sectionId: 1 });
    const unitB = makeUnit({ id: 'u2', courseId: 2, sectionId: 2 });
    const input = buildSchedulerInput({ units: [unitA, unitB] });

    const genes: Gene[] = [
      { unitId: 'u1', facultyId: 1, roomId: 1, slotId: SLOT_A },
      { unitId: 'u2', facultyId: 2, roomId: 1, slotId: SLOT_A }, // different faculty, same room+slot
    ];

    const violations = checkDoubleBookings(genes, input.maps.unitMap, input.maps.slotById, input.maps.windowByStartAndDuration);
    const roomViolations = violations.filter((v) => v.violationType === 'ROOM_DOUBLE_BOOKING');

    expect(roomViolations.length).toBeGreaterThan(0);
    expect(new Set(roomViolations.map((v) => v.geneUnitId))).toEqual(new Set(['u1', 'u2']));
    expect(violations.some((v) => v.violationType === 'FACULTY_DOUBLE_BOOKING')).toBe(false);
    expect(violations.some((v) => v.violationType === 'SECTION_DOUBLE_BOOKING')).toBe(false);
  });
});

describe('SECTION_DOUBLE_BOOKING', () => {
  it('is detected when two genes for the same section share a slot', () => {
    const unitA = makeUnit({ id: 'u1', courseId: 1, sectionId: 1 });
    const unitB = makeUnit({ id: 'u2', courseId: 2, sectionId: 1 }); // same section, different course
    const input = buildSchedulerInput({ units: [unitA, unitB] });

    const genes: Gene[] = [
      { unitId: 'u1', facultyId: 1, roomId: 1, slotId: SLOT_A },
      { unitId: 'u2', facultyId: 2, roomId: 2, slotId: SLOT_A }, // different faculty+room, same section+slot
    ];

    const violations = checkDoubleBookings(genes, input.maps.unitMap, input.maps.slotById, input.maps.windowByStartAndDuration);
    const sectionViolations = violations.filter((v) => v.violationType === 'SECTION_DOUBLE_BOOKING');

    expect(sectionViolations.length).toBeGreaterThan(0);
    expect(new Set(sectionViolations.map((v) => v.geneUnitId))).toEqual(new Set(['u1', 'u2']));
    expect(violations.some((v) => v.violationType === 'FACULTY_DOUBLE_BOOKING')).toBe(false);
    expect(violations.some((v) => v.violationType === 'ROOM_DOUBLE_BOOKING')).toBe(false);
  });
});

describe('FACULTY_UNAVAILABLE', () => {
  it('is detected when the placed faculty is marked unavailable for the slot', () => {
    const unit = makeUnit({ id: 'u1', courseId: 1, sectionId: 1 });
    const input = buildSchedulerInput({
      units: [unit],
      facultyAvailability: [{ facultyId: 1, slotId: SLOT_A, type: 'unavailable' }],
    });

    const genes: Gene[] = [{ unitId: 'u1', facultyId: 1, roomId: 1, slotId: SLOT_A }];

    const violations = checkFacultyUnavailability(
      genes,
      input.maps.facultyAvailabilityMap,
      input.maps.slotById,
      input.maps.unitMap,
      input.maps.windowByStartAndDuration,
    );

    expect(violations).toHaveLength(1);
    expect(violations[0].violationType).toBe('FACULTY_UNAVAILABLE');
    expect(violations[0].geneUnitId).toBe('u1');
  });

  it('is NOT detected when the faculty has no unavailability record for the slot', () => {
    const unit = makeUnit({ id: 'u1', courseId: 1, sectionId: 1 });
    const input = buildSchedulerInput({ units: [unit] }); // no availability records at all

    const genes: Gene[] = [{ unitId: 'u1', facultyId: 1, roomId: 1, slotId: SLOT_A }];

    const violations = checkFacultyUnavailability(
      genes,
      input.maps.facultyAvailabilityMap,
      input.maps.slotById,
      input.maps.unitMap,
      input.maps.windowByStartAndDuration,
    );

    expect(violations).toHaveLength(0);
  });
});

describe('FACULTY_WORKLOAD_EXCEEDED', () => {
  it('is detected when a faculty member\'s total scheduled hours exceed their cap', () => {
    const unitA = makeUnit({ id: 'u1', courseId: 1, sectionId: 1, durationMins: 60 });
    const unitB = makeUnit({ id: 'u2', courseId: 2, sectionId: 2, durationMins: 60 });
    const input = buildSchedulerInput({
      units: [unitA, unitB],
      effectiveWorkloadOverrides: { 1: { maxWeeklyHours: 1 } }, // 1h cap
    });

    // Same faculty, two non-overlapping 60-min sessions = 2h total > 1h cap.
    const genes: Gene[] = [
      { unitId: 'u1', facultyId: 1, roomId: 1, slotId: SLOT_A },
      { unitId: 'u2', facultyId: 1, roomId: 2, slotId: SLOT_B },
    ];

    const violations = checkFacultyWorkloadExceeded(genes, input.maps.unitMap, input.maps.slotById, input.maps.effectiveWorkload);

    expect(violations).toHaveLength(1);
    expect(violations[0].violationType).toBe('FACULTY_WORKLOAD_EXCEEDED');
  });

  it('is NOT detected when total scheduled hours are within the cap', () => {
    const unitA = makeUnit({ id: 'u1', courseId: 1, sectionId: 1, durationMins: 60 });
    const unitB = makeUnit({ id: 'u2', courseId: 2, sectionId: 2, durationMins: 60 });
    const input = buildSchedulerInput({
      units: [unitA, unitB],
      effectiveWorkloadOverrides: { 1: { maxWeeklyHours: 3 } }, // 3h cap, 2h used
    });

    const genes: Gene[] = [
      { unitId: 'u1', facultyId: 1, roomId: 1, slotId: SLOT_A },
      { unitId: 'u2', facultyId: 1, roomId: 2, slotId: SLOT_B },
    ];

    const violations = checkFacultyWorkloadExceeded(genes, input.maps.unitMap, input.maps.slotById, input.maps.effectiveWorkload);

    expect(violations).toHaveLength(0);
  });
});

describe('a clean, non-conflicting chromosome', () => {
  it('produces zero hard violations end-to-end via evaluateFitness', () => {
    const unitA = makeUnit({ id: 'u1', courseId: 1, sectionId: 1, durationMins: 60 });
    const unitB = makeUnit({ id: 'u2', courseId: 2, sectionId: 2, durationMins: 60 });
    const input = buildSchedulerInput({ units: [unitA, unitB] }); // generous defaults throughout

    // Different faculty, different rooms, non-overlapping slots, no hints, no soft weights.
    const genes: Gene[] = [
      { unitId: 'u1', facultyId: 1, roomId: 1, slotId: SLOT_A },
      { unitId: 'u2', facultyId: 2, roomId: 2, slotId: SLOT_B },
    ];

    const result = evaluateFitness(genes, input, input.maps.unitMap, true);

    expect(result.hardViolations).toBe(0);
    expect(result.score).toBe(0);
    expect(result.violations).toHaveLength(0);
  });
});
