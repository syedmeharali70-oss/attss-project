/**
 * lib/scheduler/types.ts
 *
 * All shared TypeScript interfaces for the AUTTSS timetable generator.
 * This is the contract layer — every other scheduler module imports from here.
 * No imports from other scheduler modules (dependency-graph root node).
 *
 * Enum strategy: string literal unions are defined locally rather than
 * importing from @prisma/client. This keeps non-loader scheduler modules
 * free of any ORM dependency, making them independently testable.
 * Schema drift is caught at compile time through the cast sites in loader.ts
 * (e.g. `s.shift as Shift` — TypeScript errors if the Prisma type diverges).
 *
 * Scalability note: the in-memory chromosome design is practical up to
 * approximately 5,000 schedulable units (~37 MB at V8 object overhead).
 * Beyond that, worker threads and chunked evaluation should be considered.
 */

// ── Enum mirror types ────────────────────────────────────────────────────────
// Mirror the Prisma schema enums exactly as string literal unions.

export type CourseType       = 'pure_theory' | 'hybrid' | 'pure_practical' | 'short_course';
export type EntryType        = 'theory' | 'lab' | 'tutorial';
export type RoomType         = 'lecture_hall' | 'lab' | 'seminar_room' | 'auditorium';
export type RoomTypeRequired = 'lecture_hall' | 'lab' | 'seminar_room' | 'any';
export type Shift            = 'MORNING' | 'EVENING';
export type AvailabilityType = 'preferred' | 'available' | 'unavailable';
export type DayOfWeek        = 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday';
/** Mirrors ViolationSeverity enum in schema: hard constraint vs soft constraint violation. */
export type ViolationSeverity = 'hard' | 'soft';

/**
 * The single source of truth for all soft constraint names.
 *
 * `SoftConstraintName` is DERIVED from this array — not defined separately.
 * This means adding a new constraint requires exactly one edit: add the name here.
 * The type updates automatically; the runtime validation array is already updated.
 * TypeScript's `typeof SOFT_CONSTRAINT_NAMES[number]` extracts the union of
 * all literal string values from the const tuple.
 */
export const SOFT_CONSTRAINT_NAMES = [
  'prefer_available_slot',
  'avoid_consecutive_faculty',
  'avoid_consecutive_section',
  'respect_course_cap',
  'respect_faculty_hint',
  'respect_room_hint',
] as const;

/**
 * Union of all soft constraint names — derived from SOFT_CONSTRAINT_NAMES.
 * Adding a name to SOFT_CONSTRAINT_NAMES automatically extends this type.
 */
export type SoftConstraintName = typeof SOFT_CONSTRAINT_NAMES[number];

/**
 * Strongly-typed hard constraint identifiers.
 * These are stored in ConstraintViolation.violationType for hard violations.
 */
export type HardConstraintName =
  | 'FACULTY_DOUBLE_BOOKING'
  | 'ROOM_DOUBLE_BOOKING'
  | 'SECTION_DOUBLE_BOOKING'
  | 'FACULTY_UNAVAILABLE'
  | 'FACULTY_WORKLOAD_EXCEEDED'
  | 'INVALID_GENE';

/**
 * Union of all constraint names — used as the type for
 * ViolationDetail.violationType, which can be either a hard or soft constraint.
 */
export type ConstraintName = HardConstraintName | SoftConstraintName;

// ── Minimal entity projections ───────────────────────────────────────────────
// Only the fields the generator actually reads. Display-only fields (code, name,
// label, roomNumber, employeeCode) are excluded to keep maps lean.

/** Section fields consumed by the scheduler. */
export interface SchedulerSection {
  sectionId:       number;
  curriculumId:    number;
  semesterNumber:  number;
  enrollmentCount: number;
  /**
   * Used by isWindowCompatibleWithShift (utils.ts) to filter candidate
   * windows during placement — a section's shift restricts which windows
   * are valid for it at all, enforced in findBestPlacement and
   * mutateSingleGene. (Previously referenced here as feeding a
   * "shift_alignment soft constraint" — that was never actually
   * implemented anywhere; this comment now reflects what actually reads
   * this field.)
   */
  shift:           Shift;
  isActive:        boolean;
}

/** Course fields consumed by the scheduler. */
export interface SchedulerCourse {
  courseId:     number;
  courseType:   CourseType;
  creditTheory: number;
  creditLab:    number;
  isActive:     boolean;
}

/** CourseSessionRule as loaded — maps a course type+credit combination to scheduling params. */
export interface SchedulerRule {
  ruleId:           number;
  courseType:       CourseType;
  creditTheory:     number;
  creditLab:        number;
  entryType:        EntryType;
  sessionsPerWeek:  number;
  durationMins:     number;
  roomTypeRequired: RoomTypeRequired;
}

/** Room fields consumed by the scheduler. */
export interface SchedulerRoom {
  roomId:      number;
  roomType:    RoomType;
  capacity:    number;
  isActive:    boolean;
  /**
   * Building ID for the room, loaded from the Room table.
   * Required for future zone/travel-time soft constraints.
   * null when the room has no building assignment (should not occur in practice).
   */
  buildingId:  number | null;
}

/** TimeSlot with HH:MM strings — converted from Prisma @db.Time(0) Date objects in loader.ts. */
export interface SchedulerSlot {
  slotId:       number;
  dayOfWeek:    DayOfWeek;
  /** 24-hour HH:MM, e.g. "08:30". Converted from Prisma Date at load time. */
  startTime:    string;
  /** 24-hour HH:MM, e.g. "09:30". Converted from Prisma Date at load time. */
  endTime:      string;
  /** Minutes since midnight for startTime — precomputed to avoid repeated toMins() calls. */
  startMinute:  number;
  /** Minutes since midnight for endTime — precomputed to avoid repeated toMins() calls. */
  endMinute:    number;
  durationMins: number;
  isActive:     boolean;
}

/**
 * A placement window built from one or more consecutive atomic TimeSlots on
 * the same day, whose combined span exactly equals a SchedulableUnit's
 * durationMins. Replaces the old assumption that one gene = one TimeSlot row.
 *
 * A gene's own slotId is the FIRST atomic slot in the window — atomicSlotIds
 * carries the full set that must be marked occupied by commitPlacement and
 * checked by every conflict function (checkDoubleBookings,
 * checkFacultyUnavailability, scorePlacement, mutateSingleGene).
 */
export interface CompositeWindow {
  /** Synthetic key: `${dayOfWeek}:${atomicSlotIds[0]}:${durationMins}` — unique per window. */
  windowId:      string;
  /** Ordered, consecutive atomic TimeSlot IDs this window consumes. Length = durationMins / 60. */
  atomicSlotIds: number[];
  dayOfWeek:     DayOfWeek;
  /** Window's own start — equals its first atomic slot's startTime. */
  startTime:     string;
  /** Window's own end — equals its last atomic slot's endTime. */
  endTime:       string;
  /** Sum of constituent atomic slot durations — always 60, 120, or 180 by construction. */
  durationMins:  number;
}


/** Resolved effective workload constraints for one faculty member. */
export interface EffectiveWorkload {
  facultyId:        number;
  /**
   * Effective weekly hour ceiling: FacultyWorkloadPolicy.maxWeeklyHours
   * when set, falling back to Faculty.maxWeeklyHours.
   * The engine always reads this value — never the raw Faculty field.
   */
  maxWeeklyHours:   number;
  /** Maximum courses per semester. null = no cap. */
  maxCoursesPerSem: number | null;
  /**
   * True if the faculty's contractEnd date is before the academic term's startDate.
   * Faculty with contractExpired=true are excluded from qualifiedFaculty maps.
   */
  contractExpired:  boolean;
}

// ── Schedulable Unit ────────────────────────────────────────────────────────

/**
 * A SchedulableUnit represents one session that must be placed in the timetable.
 * Derived by expanding SectionCourseAssignments × CourseSessionRules:
 *   one assignment × N entryTypes × M sessionsPerWeek = N×M units.
 *
 * Example: a hybrid course (3T+1L) matches two CourseSessionRule rows:
 *   theory × 3 sessions/week → 3 SchedulableUnits (entryType='theory')
 *   lab    × 1 session/week  → 1 SchedulableUnit  (entryType='lab')
 *   Total: 4 units per assignment.
 *
 * Unit ID format: `${assignmentId}:${entryType}:${sessionIndex}` (string).
 * String keys are used because they are the keys of the roomCandidates Map
 * (and Maps require value-equality, which string keys provide unlike objects).
 */
export interface SchedulableUnit {
  /** Stable string key: `${assignmentId}:${entryType}:${sessionIndex}` */
  id:                    string;
  assignmentId:          number;
  sessionId:             number;
  sectionId:             number;
  courseId:              number;
  entryType:             EntryType;
  /** From the matching CourseSessionRule. */
  durationMins:          number;
  roomTypeRequired:      RoomTypeRequired;
  /**
   * Admin-provided faculty hint (normalized to null if the hinted faculty is
   * inactive, contract-expired, or lacks expertise for this course).
   */
  hintFacultyId:         number | null;
  /**
   * Admin-provided room hint (normalized to null if the room is inactive,
   * wrong type, or below capacity for this section's enrollment).
   */
  hintRoomId:            number | null;
  respectsFacultyPolicy: boolean;
}

// ── In-memory lookup maps ───────────────────────────────────────────────────

/**
 * All precomputed in-memory structures needed by the GA engine for O(1) lookups.
 * Built once by loader.ts before the evolution loop starts. Read-only during GA.
 */
export interface SchedulerMaps {
  /**
   * courseId → active, qualified, contract-valid faculty IDs.
   * Precomputed from FacultyCourseExpertise ∩ active faculty ∩ non-expired contracts.
   * O(1) lookup: "which faculty can teach course C?"
   */
  qualifiedFaculty: Map<number, number[]>;

  /**
   * schedulableUnitId → room IDs satisfying roomTypeRequired AND capacity >= enrollmentCount.
   * Precomputed from Room data. Empty array = unit has no valid room (caught at load time).
   * O(1) lookup: "which rooms can host unit U?"
   */
  roomCandidates: Map<string, number[]>;

  /**
   * durationMins → active CompositeWindows of exactly that duration, each
   * built from consecutive same-day atomic TimeSlots (see CompositeWindow).
   * Precomputed so the engine can retrieve valid placement windows for a
   * unit in O(1), same call shape as the old exact-duration TimeSlot lookup
   * it replaces — a unit needing 180min now gets 3-atomic-slot windows
   * instead of whole 180min TimeSlot rows.
   * O(1) lookup: "which windows match the duration required by unit U?"
   */
  slotsByDuration: Map<number, CompositeWindow[]>;

  /**
   * facultyId → Map<slotId, AvailabilityType>.
   * Nested map for O(1) lookup: "what is faculty F's availability in slot S?"
   * A missing outer or inner key means the faculty has no recorded preference →
   * treated as 'available' by the fitness function.
   */
  facultyAvailabilityMap: Map<number, Map<number, AvailabilityType>>;

  /**
   * facultyId → EffectiveWorkload (resolved ceiling; contractExpired flag).
   * The engine always reads workload limits from here, never from raw Faculty data.
   */
  effectiveWorkload: Map<number, EffectiveWorkload>;

  /**
   * constraintName → weight (0–100, from SoftConstraintConfig).
   * Merged: session-specific overrides global (sessionId=null) rows.
   * Only isActive=true constraints are included.
   * Missing key → fitness function should default to 0 (constraint not configured).
   */
  softWeights: Map<SoftConstraintName, number>;

  /**
   * slotId → SchedulerSlot.
   * All active slots indexed for O(1) lookup during fitness evaluation.
   */
  slotById: Map<number, SchedulerSlot>;

  /**
   * `${startAtomicSlotId}:${durationMins}` → CompositeWindow.
   * A Gene stores only its starting atomic slotId (the existing Gene shape
   * is unchanged) — every function that needs the FULL set of atomic slots
   * a gene occupies (checkDoubleBookings, checkFacultyUnavailability,
   * scorePlacement, commitPlacement, mutation, repair) resolves it here via
   * the gene's slotId plus its unit's durationMins. O(1), avoids re-deriving
   * consecutive-slot windows at conflict-check time.
   */
  windowByStartAndDuration: Map<string, CompositeWindow>;

  /**
   * sectionId → SchedulerSection (enrollmentCount, shift, curriculumId).
   * Contains only sections referenced by this session's assignments.
   */
  sectionById: Map<number, SchedulerSection>;

  /**
   * roomId → SchedulerRoom (roomType, capacity).
   * All active rooms indexed for O(1) lookup.
   */
  roomById: Map<number, SchedulerRoom>;

  /**
   * Set of all active, non-expired faculty IDs available for this session.
   * Used by the engine for O(1) membership tests ("is this facultyId valid?").
   * Replaces the former facultyById Map<number, SchedulerFaculty> — a Map keyed
   * by ID where the value object had no fields not derivable from the key itself.
   */
  activeFacultyIds: Set<number>;

  /**
   * courseId → SchedulerCourse (courseType, creditTheory, creditLab).
   * Populated from the already-built courseMap in loader.ts.
   * Provides O(1) course lookups for the engine and future constraint checkers
   * without requiring a separate DB query.
   */
  courseById: Map<number, SchedulerCourse>;

  /**
   * unitId → original index in SchedulerInput.units[].
   * Enables O(1) chromosome writes in createGreedyChromosome without a
   * linear indexOf() scan. The engine sorts units by placement difficulty
   * but must write each gene into the chromosome at the unit's ORIGINAL
   * position, because evaluateFitness reads chromosome[i] expecting units[i].
   * This map is the bridge between sorted placement order and storage order.
   */
  unitIndex: Map<string, number>;

  /**
   * unitId → SchedulableUnit.
   * Built once by loader.ts from SchedulerInput.units; reused by every call to
   * evaluateFitness() and by the engine during initialization and mutation.
   * Avoids rebuilding this lookup on every fitness evaluation.
   */
  unitMap: Map<string, SchedulableUnit>;
}

// ── SchedulerInput ──────────────────────────────────────────────────────────

/**
 * Complete input package passed from loader.ts to engine.ts.
 * Immutable during the evolution loop.
 */
export interface SchedulerInput {
  sessionId:     number;
  termId:        number;
  /** Academic term start date — used for faculty contract window validation. */
  termStartDate: Date;
  /** Algorithm identifier from SchedulingSession.algorithm (e.g. "GA"). */
  algorithm:     string;
  /** All active time slots. The engine uses slotsByDuration for initialization. */
  slots:         SchedulerSlot[];
  /** Expanded schedulable units: one entry per weekly session that must be placed. */
  units:         SchedulableUnit[];
  /** All precomputed lookup structures. Read-only during the GA loop. */
  maps:          SchedulerMaps;
}

// ── Gene and Chromosome ─────────────────────────────────────────────────────

/**
 * A Gene represents the scheduled placement of one SchedulableUnit.
 * The GA manipulates arrays of genes (chromosomes) to find the best timetable.
 */
export interface Gene {
  /** References SchedulableUnit.id — stable across all chromosomes. */
  unitId:    string;
  facultyId: number;
  roomId:    number;
  slotId:    number;
}

/**
 * A Chromosome is one complete proposed timetable.
 * Invariant: genes.length === units.length (one gene per schedulable unit).
 */
export type Chromosome = Gene[];

/** A population is the working set of chromosomes in one generation. */
export type Population = Chromosome[];

// ── Fitness ─────────────────────────────────────────────────────────────────

/** Result of evaluating one chromosome against all constraints. */
export interface FitnessResult {
  /**
   * Raw fitness score. Lower is better (penalty-based).
   * 0 = perfect timetable (zero violations of any kind).
   */
  score:          number;
  hardViolations: number;
  softViolations: number;
  /** Per-violation breakdown for ConstraintViolation persistence in writer.ts. */
  violations:     ViolationDetail[];
}

/** One constraint violation found during chromosome evaluation. */
export interface ViolationDetail {
  /** Must match ViolationSeverity enum in schema: 'hard' or 'soft'. */
  severity:      ViolationSeverity;
  /**
   * Strongly-typed constraint name. Hard violations use HardConstraintName
   * identifiers; soft violations use SoftConstraintName identifiers.
   * Both are members of ConstraintName.
   */
  violationType: ConstraintName;
  description:   string;
  /** unitId of the gene that caused this violation — links to TimetableEntry via entryId. */
  geneUnitId:    string;
  /**
   * Snapshot of the gene's placement (IDs only, not yet resolved to
   * human-readable names) at the moment this violation was detected.
   * Populated by checkDoubleBookings() so the UI can show full placement
   * details even for a gene whose TimetableEntry write was skipped by a
   * DB unique constraint (e.g. uq_faculty_slot) — in that case entryId is
   * null and there's nothing to join against, but this snapshot still
   * describes what was actually proposed. Optional: other violation-
   * detecting functions don't currently populate it.
   */
  geneSnapshot?: {
    sectionId: number;
    courseId:  number;
    facultyId: number;
    roomId:    number;
    slotId:    number;
    entryType: EntryType;
    /**
     * The session's true duration in minutes (60/120/180), captured at
     * violation-detection time — added so a violation can still show the
     * correct session interval even if its TimetableEntry (and therefore
     * TimetableEntry.durationMins) is later deleted, which is exactly the
     * scenario this snapshot exists for in the first place.
     *
     * Optional for backward compatibility: snapshots captured before this
     * field existed simply won't have it. Every consumer must fall back to
     * slot.durationMins for those — see resolveSessionDurationMins in
     * utils.ts, the same fallback pattern TimetableEntry.durationMins uses.
     */
    durationMins?: number;
  };
}

// ── Engine result ────────────────────────────────────────────────────────────

/** Output of engine.ts — the best chromosome found and its evaluation metadata. */
export interface EngineResult {
  bestChromosome:  Chromosome;
  bestFitness:     FitnessResult;
  generationCount: number;
  /**
   * Best fitness score at the end of each generation (index 0 = gen 1).
   * Written to TimetableStaging by writer.ts to record algorithm progress.
   */
  generationBest:  number[];
}

// ── Error ────────────────────────────────────────────────────────────────────

/**
 * Thrown by loader.ts when the session input is fundamentally unsolvable
 * (missing rules, no qualified faculty, no valid rooms, no schedulable units).
 * The /run API route catches this and sets session.status = 'failed'.
 */
export class SchedulerInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SchedulerInputError';
  }
}