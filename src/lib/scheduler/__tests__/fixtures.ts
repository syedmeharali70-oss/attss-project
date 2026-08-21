/**
 * Shared test fixtures for scheduler correctness tests.
 *
 * Not a test file itself (no .test.ts suffix) — a small, deliberately minimal
 * builder for hand-constructed SchedulerInput/SchedulerMaps so each test can
 * assert exact, known outcomes without touching Prisma/loader.ts.
 *
 * Slot layout: six consecutive 30-minute atomic slots on Monday, 08:00-11:00.
 * buildCompositeWindows() (the real function from utils.ts) turns these into
 * composite windows — WINDOW_SIZES = [2,3,4,5,6], so durationMins=60 windows
 * are every 2-atomic-slot run: starts at atomic slots 1 ([1,2]), 2 ([2,3]),
 * 3 ([3,4]), 4 ([4,5]), and 5 ([5,6]).
 *
 * SLOT_A (start 1, [1,2]), SLOT_B (start 3, [3,4]), and SLOT_C (start 5,
 * [5,6]) are three 60-minute windows that pairwise share no atomic slot —
 * use these whenever a test needs multiple genuinely non-overlapping
 * placements. The odd-numbered in-between starts (2, 4) overlap their
 * neighbors and are intentionally left unused by the fixtures below to
 * avoid accidental double-booking in tests that don't want it.
 */
import type {
  SchedulerInput,
  SchedulerMaps,
  SchedulerSlot,
  SchedulableUnit,
  EffectiveWorkload,
  AvailabilityType,
  SoftConstraintName,
  SchedulerSection,
  SchedulerRoom,
  SchedulerCourse,
  EntryType,
  RoomTypeRequired,
  Shift,
} from '../types';
import { buildCompositeWindows } from '../utils';

export const DAY = 'Monday' as const;

/** Starting atomic slotId of the 60-min window [1,2] — 08:00-09:00. */
export const SLOT_A = 1;
/** Starting atomic slotId of the 60-min window [3,4] — 09:00-10:00. Non-overlapping with SLOT_A. */
export const SLOT_B = 3;
/** Starting atomic slotId of the 60-min window [5,6] — 10:00-11:00. Non-overlapping with SLOT_A and SLOT_B. */
export const SLOT_C = 5;

export function createSlots(): SchedulerSlot[] {
  const starts = ['08:00', '08:30', '09:00', '09:30', '10:00', '10:30'];
  return starts.map((startTime, i) => {
    const [h, m] = startTime.split(':').map(Number);
    const startMinute = h * 60 + m;
    const endMinute = startMinute + 30;
    const endTime =
      `${String(Math.floor(endMinute / 60)).padStart(2, '0')}:${String(endMinute % 60).padStart(2, '0')}`;
    return {
      slotId: i + 1,
      dayOfWeek: DAY,
      startTime,
      endTime,
      startMinute,
      endMinute,
      durationMins: 30,
      isActive: true,
    };
  });
}

export interface UnitSpec {
  id: string;
  assignmentId?: number;
  sessionId?: number;
  sectionId?: number;
  courseId?: number;
  entryType?: EntryType;
  durationMins?: number;
  roomTypeRequired?: RoomTypeRequired;
  hintFacultyId?: number | null;
  hintRoomId?: number | null;
  respectsFacultyPolicy?: boolean;
}

export function makeUnit(spec: UnitSpec): SchedulableUnit {
  return {
    id:                    spec.id,
    assignmentId:          spec.assignmentId ?? 1,
    sessionId:             spec.sessionId ?? 1,
    sectionId:             spec.sectionId ?? 1,
    courseId:              spec.courseId ?? 1,
    entryType:             spec.entryType ?? 'theory',
    durationMins:          spec.durationMins ?? 60,
    roomTypeRequired:      spec.roomTypeRequired ?? 'any',
    hintFacultyId:         spec.hintFacultyId ?? null,
    hintRoomId:            spec.hintRoomId ?? null,
    respectsFacultyPolicy: spec.respectsFacultyPolicy ?? true,
  };
}

export interface BuildInputOptions {
  units: SchedulableUnit[];
  facultyIds?: number[];
  roomIds?: number[];
  effectiveWorkloadOverrides?: Record<number, Partial<EffectiveWorkload>>;
  facultyAvailability?: Array<{ facultyId: number; slotId: number; type: AvailabilityType }>;
  softWeights?: Partial<Record<SoftConstraintName, number>>;
  sectionOverrides?: Record<number, Partial<SchedulerSection>>;
  sectionShift?: Shift;
}

/**
 * Assembles a minimal, valid SchedulerInput around the given units.
 * Defaults are deliberately generous (workload caps effectively unlimited,
 * no availability restrictions, no soft weights configured) so a test only
 * needs to override exactly the dimension it's exercising.
 */
export function buildSchedulerInput(opts: BuildInputOptions): SchedulerInput {
  const slots = createSlots();
  const { slotsByDuration, windowByStartAndDuration } = buildCompositeWindows(slots);
  const slotById = new Map(slots.map((s) => [s.slotId, s]));

  const units = opts.units;
  const unitMap = new Map(units.map((u) => [u.id, u]));
  const unitIndex = new Map(units.map((u, i) => [u.id, i]));

  const courseIds = [...new Set(units.map((u) => u.courseId))];
  const facultyIds = opts.facultyIds ?? [1, 2, 3];
  const qualifiedFaculty = new Map<number, number[]>();
  for (const courseId of courseIds) qualifiedFaculty.set(courseId, facultyIds);

  const roomIds = opts.roomIds ?? [1, 2, 3];
  const roomCandidates = new Map<string, number[]>();
  for (const u of units) roomCandidates.set(u.id, roomIds);

  const effectiveWorkload = new Map<number, EffectiveWorkload>();
  for (const fid of facultyIds) {
    effectiveWorkload.set(fid, {
      facultyId:        fid,
      maxWeeklyHours:   999,
      maxCoursesPerSem: null,
      contractExpired:  false,
      ...opts.effectiveWorkloadOverrides?.[fid],
    });
  }

  const facultyAvailabilityMap = new Map<number, Map<number, AvailabilityType>>();
  for (const rec of opts.facultyAvailability ?? []) {
    let m = facultyAvailabilityMap.get(rec.facultyId);
    if (!m) { m = new Map(); facultyAvailabilityMap.set(rec.facultyId, m); }
    m.set(rec.slotId, rec.type);
  }

  const softWeights = new Map<SoftConstraintName, number>(
    Object.entries(opts.softWeights ?? {}) as [SoftConstraintName, number][],
  );

  const sectionIds = [...new Set(units.map((u) => u.sectionId))];
  const sectionById = new Map<number, SchedulerSection>();
  for (const sid of sectionIds) {
    sectionById.set(sid, {
      sectionId:       sid,
      curriculumId:    1,
      semesterNumber:  1,
      enrollmentCount: 30,
      shift:           opts.sectionShift ?? 'MORNING',
      isActive:        true,
      ...opts.sectionOverrides?.[sid],
    });
  }

  const roomById = new Map<number, SchedulerRoom>();
  for (const rid of roomIds) {
    roomById.set(rid, { roomId: rid, roomType: 'lecture_hall', capacity: 100, isActive: true, buildingId: 1 });
  }

  const courseById = new Map<number, SchedulerCourse>();
  for (const cid of courseIds) {
    courseById.set(cid, { courseId: cid, courseType: 'pure_theory', creditTheory: 3, creditLab: 0, isActive: true });
  }

  const activeFacultyIds = new Set(facultyIds);

  const maps: SchedulerMaps = {
    qualifiedFaculty,
    roomCandidates,
    slotsByDuration,
    facultyAvailabilityMap,
    effectiveWorkload,
    softWeights,
    slotById,
    windowByStartAndDuration,
    sectionById,
    roomById,
    activeFacultyIds,
    courseById,
    unitIndex,
    unitMap,
  };

  return {
    sessionId:     1,
    termId:        1,
    termStartDate: new Date('2026-01-01T00:00:00Z'),
    algorithm:     'GA',
    slots,
    units,
    maps,
  };
}
