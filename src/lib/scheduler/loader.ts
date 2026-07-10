/**
 * lib/scheduler/loader.ts
 *
 * Loads all data required by the timetable generator from the database and
 * constructs the in-memory lookup structures (Maps/Sets) the GA engine needs
 * for O(1) access during fitness evaluation.
 *
 * This is the ONLY scheduler module with database access. All other modules
 * work entirely from the SchedulerInput returned by loadSchedulerData().
 *
 * ── Loading phases ─────────────────────────────────────────────────────────
 *
 * Phase A (parallel — all queries are independent of each other):
 *   SchedulingSession, SectionCourseAssignment, TimeSlot, Room,
 *   Faculty, SoftConstraintConfig
 *   Sections and Courses filtered to only those referenced by assignments.
 *
 * Phase B (parallel — requires Phase A IDs to scope queries):
 *   AcademicTerm, CourseSessionRule (full table — see note below),
 *   FacultyAvailability, FacultyCourseExpertise, FacultyWorkloadPolicy
 *
 * ── CourseSessionRule fetch strategy ───────────────────────────────────────
 * The CourseSessionRule table has at most 4 (courseTypes) × ~6 (credit combos)
 * × 3 (entryTypes) = 72 rows in any schema. In practice far fewer (<20).
 * Fetching all rows is cheaper than building a Prisma OR-array of four-column
 * tuples. The table is filtered in memory via ruleByKey after loading.
 *
 * ── Shift-based slot filtering ─────────────────────────────────────────────
 * TimeSlot has no shift field in the schema. MORNING/EVENING filtering
 * cannot be applied as a hard domain constraint. section.shift is stored
 * on SchedulerSection for the fitness function to use as a soft preference
 * (shift_alignment constraint).
 *
 * ── Soft weight contract ───────────────────────────────────────────────────
 * softWeights only contains constraints with isActive=true records in the DB.
 * Missing keys are treated as weight=0 by the fitness function (no penalty).
 * Fitness.ts uses: softWeights.get(name) ?? 0
 */

import { prisma } from '@/lib/prisma';
import type {
  SchedulerInput,
  SchedulerMaps,
  SchedulerSection,
  SchedulerCourse,
  SchedulerRoom,
  SchedulerSlot,
  SchedulerRule,
  SchedulableUnit,
  EffectiveWorkload,
  AvailabilityType,
  RoomType,
  RoomTypeRequired,
  SoftConstraintName,
} from './types';
import { SOFT_CONSTRAINT_NAMES } from './types';
import { SchedulerInputError } from './types';
import { fromTimeDate, toMins, ruleKey, schedulableUnitId } from './utils';

// ── Room type compatibility ──────────────────────────────────────────────────

/**
 * Returns true if a room's actual type satisfies a course's roomTypeRequired.
 * 'any' matches all room types (including 'auditorium', which has no direct
 * RoomTypeRequired value of its own).
 */
function roomTypeMatches(required: RoomTypeRequired, actual: RoomType): boolean {
  if (required === 'any') return true;
  return (required as string) === (actual as string);
}

// ── Entry type expansion ─────────────────────────────────────────────────────

/**
 * Returns { required, optional } entry type lists for a CourseType.
 *
 * REQUIRED: throws SchedulerInputError if no CourseSessionRule exists.
 * OPTIONAL: silently skipped if no rule found (e.g. tutorial not configured).
 *
 *   pure_theory:    required=['theory']        optional=['tutorial']
 *   hybrid:         required=['theory','lab']   optional=[]
 *   pure_practical: required=['lab']            optional=[]
 *   short_course:   required=['theory']         optional=[]
 */
function getEntryTypesForCourse(courseType: string): {
  required: Array<'theory' | 'lab' | 'tutorial'>;
  optional: Array<'theory' | 'lab' | 'tutorial'>;
} {
  switch (courseType) {
    case 'pure_theory':    return { required: ['theory'],        optional: ['tutorial'] };
    case 'hybrid':         return { required: ['theory', 'lab'], optional: [] };
    case 'pure_practical': return { required: ['lab'],           optional: [] };
    case 'short_course':   return { required: ['theory'],        optional: [] };
    default:               return { required: ['theory'],        optional: [] };
  }
}

// ── Main loader ──────────────────────────────────────────────────────────────

/**
 * Load all data for a scheduling run and return a complete SchedulerInput.
 *
 * @param sessionId — the SchedulingSession to load (must be status='running')
 * @throws SchedulerInputError for unsolvable or misconfigured input data
 */
export async function loadSchedulerData(sessionId: number): Promise<SchedulerInput> {

  // ══ Phase A: parallel independent queries ══════════════════════════════════

  const [
    session,
    rawAssignments,
    rawSlots,
    rawRooms,
    rawFaculty,
    rawSoftConfigs,
  ] = await Promise.all([

    // SchedulingSession — gate check + metadata
    prisma.schedulingSession.findUnique({
      where:  { sessionId },
      select: { sessionId: true, termId: true, status: true, algorithm: true },
    }),

    // SectionCourseAssignment — defines what must be scheduled
    prisma.sectionCourseAssignment.findMany({
      where:  { sessionId },
      select: {
        assignmentId:          true,
        sessionId:             true,
        sectionId:             true,
        courseId:              true,
        facultyId:             true,
        roomId:                true,
        isElective:            true,
        isRepeat:              true,
        respectsFacultyPolicy: true,
        overrideNotes:         true,
      },
    }),

    // TimeSlot — all active slots (shift filtering is a soft constraint, not hard)
    prisma.timeSlot.findMany({
      where:  { isActive: true },
      select: { slotId: true, dayOfWeek: true, startTime: true, endTime: true, durationMins: true, isActive: true },
    }),

    // Room — all active rooms
    prisma.room.findMany({
      where:  { isActive: true },
      select: { roomId: true, roomType: true, capacity: true, isActive: true, buildingId: true },
    }),

    // Faculty — all active members (base maxWeeklyHours for EffectiveWorkload fallback)
    prisma.faculty.findMany({
      where:  { isActive: true },
      select: { facultyId: true, maxWeeklyHours: true, isActive: true },
    }),

    // SoftConstraintConfig — both global (null) and session-specific rows
    prisma.softConstraintConfig.findMany({
      where:  { OR: [{ sessionId: sessionId }, { sessionId: null }], isActive: true },
      select: { sessionId: true, constraintName: true, weight: true },
    }),
  ]);

  // ── Gate checks ───────────────────────────────────────────────────────────

  if (!session) {
    throw new SchedulerInputError(`Scheduling session #${sessionId} not found`);
  }
  if (session.status !== 'running') {
    throw new SchedulerInputError(
      `Session #${sessionId} is '${session.status}'; expected 'running'. ` +
      'The /run endpoint must patch status to running before calling the loader.'
    );
  }
  if (rawAssignments.length === 0) {
    throw new SchedulerInputError(
      `Session #${sessionId} has no SectionCourseAssignments. ` +
      'Add course assignments before running the generator.'
    );
  }
  if (rawSlots.length === 0) {
    throw new SchedulerInputError('No active time slots found. Activate time slots before running.');
  }
  if (rawRooms.length === 0) {
    throw new SchedulerInputError('No active rooms found. Activate rooms before running.');
  }
  if (rawFaculty.length === 0) {
    throw new SchedulerInputError('No active faculty found. Activate faculty before running.');
  }

  // ── Derive ID sets from assignments for scoped Phase B queries ─────────────

  const assignedSectionIds = Array.from(new Set(rawAssignments.map((a) => a.sectionId)));
  const assignedCourseIds  = Array.from(new Set(rawAssignments.map((a) => a.courseId)));
  const activeFacultyIdArr = rawFaculty.map((f) => f.facultyId);

  // ══ Phase B: parallel queries scoped to Phase A results ════════════════════

  const [
    academicTerm,
    rawRules,
    rawSections,
    rawCourses,
    rawAvailability,
    rawExpertise,
    rawWorkloadPolicies,
  ] = await Promise.all([

    // AcademicTerm — start date needed for faculty contract window validation
    prisma.academicTerm.findUnique({
      where:  { termId: session.termId },
      select: { termId: true, startDate: true, endDate: true },
    }),

    // CourseSessionRule — entire table (see file header for fetch-all rationale)
    // O(rules) where rules ≤ 72 in any real schema; filtering in-memory is simpler
    // than building a Prisma OR-array of four-column composite key tuples.
    prisma.courseSessionRule.findMany({
      select: {
        ruleId:          true,
        courseType:      true,
        creditTheory:    true,
        creditLab:       true,
        entryType:       true,
        sessionsPerWeek: true,
        durationMins:    true,
        roomTypeRequired: true,
      },
    }),

    // Section — only sections referenced by this session's assignments
    prisma.section.findMany({
      where:  { sectionId: { in: assignedSectionIds } },
      select: { sectionId: true, curriculumId: true, semesterNumber: true, enrollmentCount: true, shift: true, isActive: true },
    }),

    // Course — only courses referenced by this session's assignments
    prisma.course.findMany({
      where:  { courseId: { in: assignedCourseIds }, isActive: true },
      select: { courseId: true, courseType: true, creditTheory: true, creditLab: true, isActive: true },
    }),

    // FacultyAvailability — for all active faculty in this institution
    // (not just assignment-hinted faculty, because qualifiedFaculty may include
    // any active expert regardless of hints)
    prisma.facultyAvailability.findMany({
      where:  { facultyId: { in: activeFacultyIdArr } },
      select: { facultyId: true, slotId: true, availabilityType: true },
    }),

    // FacultyCourseExpertise — scoped to active faculty × assigned courses
    prisma.facultyCourseExpertise.findMany({
      where:  { facultyId: { in: activeFacultyIdArr }, courseId: { in: assignedCourseIds } },
      select: { facultyId: true, courseId: true },
    }),

    // FacultyWorkloadPolicy — optional 1-to-1; not all faculty have a row
    prisma.facultyWorkloadPolicy.findMany({
      where:  { facultyId: { in: activeFacultyIdArr } },
      select: { facultyId: true, maxWeeklyHours: true, maxCoursesPerSem: true, contractEnd: true },
    }),
  ]);

  if (!academicTerm) {
    throw new SchedulerInputError(
      `Academic term #${session.termId} not found for session #${sessionId}`
    );
  }

  // ── Convert @db.Time(0) Date objects to HH:MM strings ─────────────────────
  // Prisma returns TIME fields as JavaScript Date objects. We convert immediately
  // so no other module ever deals with raw Date objects for time values.

  const slots: SchedulerSlot[] = rawSlots.map((s) => {
    const startTime = fromTimeDate(s.startTime as unknown as Date);
    const endTime   = fromTimeDate(s.endTime   as unknown as Date);
    return {
      slotId:       s.slotId,
      dayOfWeek:    s.dayOfWeek as SchedulerSlot['dayOfWeek'],
      startTime,
      endTime,
      startMinute:  toMins(startTime),
      endMinute:    toMins(endTime),
      durationMins: s.durationMins,
      isActive:     s.isActive,
    };
  });

  // ── Build index maps for raw data ──────────────────────────────────────────
  // O(N) passes over each loaded array.

  const ruleByKey = new Map<string, SchedulerRule>();      // O(rules)
  for (const rule of rawRules) {
    ruleByKey.set(ruleKey(rule.courseType, rule.creditTheory, rule.creditLab, rule.entryType), rule as SchedulerRule);
  }

  const courseMap = new Map<number, SchedulerCourse>();    // O(courses)
  for (const c of rawCourses) {
    courseMap.set(c.courseId, c as SchedulerCourse);
  }

  const sectionMap = new Map<number, SchedulerSection>(); // O(sections)
  for (const s of rawSections) {
    sectionMap.set(s.sectionId, {
      sectionId:       s.sectionId,
      curriculumId:    s.curriculumId,
      semesterNumber:  s.semesterNumber,
      enrollmentCount: s.enrollmentCount,
      shift:           s.shift as SchedulerSection['shift'],
      isActive:        s.isActive,
    });
  }

  const policyByFacultyId = new Map<number, typeof rawWorkloadPolicies[number]>(); // O(policies)
  for (const p of rawWorkloadPolicies) {
    policyByFacultyId.set(p.facultyId, p);
  }

  // ── Build EffectiveWorkload map ────────────────────────────────────────────
  // O(faculty): resolve workload ceiling (policy override ?? faculty base) and
  // determine contract expiry relative to the academic term's start date.

  const effectiveWorkload = new Map<number, EffectiveWorkload>();
  for (const f of rawFaculty) {
    const policy         = policyByFacultyId.get(f.facultyId);
    const maxWeeklyHours = (policy?.maxWeeklyHours ?? null) ?? f.maxWeeklyHours;
    const contractExpired =
      policy?.contractEnd != null && policy.contractEnd < academicTerm.startDate;

    effectiveWorkload.set(f.facultyId, {
      facultyId:        f.facultyId,
      maxWeeklyHours,
      maxCoursesPerSem: policy?.maxCoursesPerSem ?? null,
      contractExpired,
    });
  }

  // ── Build faculty availability map ────────────────────────────────────────
  // O(availability records): nested Map<facultyId, Map<slotId, AvailabilityType>>

  const facultyAvailabilityMap = new Map<number, Map<number, AvailabilityType>>();
  for (const a of rawAvailability) {
    let slotMap = facultyAvailabilityMap.get(a.facultyId);
    if (!slotMap) {
      slotMap = new Map();
      facultyAvailabilityMap.set(a.facultyId, slotMap);
    }
    slotMap.set(a.slotId, a.availabilityType as AvailabilityType);
  }

  // ── Build faculty expertise index ─────────────────────────────────────────
  // O(expertise): courseId → Set<facultyId> (faculty qualified to teach this course)

  const expertiseByCourse = new Map<number, Set<number>>();
  for (const e of rawExpertise) {
    let set = expertiseByCourse.get(e.courseId);
    if (!set) {
      set = new Set();
      expertiseByCourse.set(e.courseId, set);
    }
    set.add(e.facultyId);
  }

  // ── Build qualifiedFaculty map ─────────────────────────────────────────────
  // O(courses × experts): for each assigned course, collect active non-expired faculty
  // who have FacultyCourseExpertise for that course.

  const qualifiedFaculty = new Map<number, number[]>();
  for (const courseId of assignedCourseIds) {
    const expertsForCourse = expertiseByCourse.get(courseId) ?? new Set<number>();
    const qualifiedIds: number[] = [];
    for (const facultyId of expertsForCourse) {
      const workload = effectiveWorkload.get(facultyId);
      if (workload && !workload.contractExpired) {
        qualifiedIds.push(facultyId);
      }
    }
    qualifiedFaculty.set(courseId, qualifiedIds);
  }

  // ── Build activeFacultyIds set ────────────────────────────────────────────
  // O(faculty): Set<number> of all active, non-expired faculty IDs.
  // Used by the engine for O(1) membership tests.

  const activeFacultyIds = new Set<number>();
  for (const f of rawFaculty) {
    const workload = effectiveWorkload.get(f.facultyId);
    if (workload && !workload.contractExpired) {
      activeFacultyIds.add(f.facultyId);
    }
  }

  // ── Build slotsByDuration map ──────────────────────────────────────────────
  // O(slots): durationMins → SchedulerSlot[]. Precomputed so the engine can
  // retrieve valid slots for a unit in O(1) during chromosome initialization,
  // avoiding O(slots) scan per unit per initialization attempt.

  const slotsByDuration = new Map<number, SchedulerSlot[]>();
  for (const slot of slots) {
    let arr = slotsByDuration.get(slot.durationMins);
    if (!arr) {
      arr = [];
      slotsByDuration.set(slot.durationMins, arr);
    }
    arr.push(slot);
  }

  // ── Build slotById and roomById index maps ─────────────────────────────────

  const slotById = new Map<number, SchedulerSlot>();     // O(slots)
  for (const s of slots) slotById.set(s.slotId, s);

  const roomById = new Map<number, SchedulerRoom>();     // O(rooms)
  for (const r of rawRooms) {
    roomById.set(r.roomId, {
      roomId:     r.roomId,
      roomType:   r.roomType as RoomType,
      capacity:   r.capacity,
      isActive:   r.isActive,
      buildingId: r.buildingId ?? null,
    });
  }

  // ── Expand assignments into schedulable units ──────────────────────────────
  // O(assignments × entryTypes × sessionsPerWeek)

  const units: SchedulableUnit[] = [];
  const missingRules: string[]   = [];

  for (const assignment of rawAssignments) {
    const course = courseMap.get(assignment.courseId);
    if (!course) continue; // course deactivated after assignment creation — skip

    const { required, optional } = getEntryTypesForCourse(course.courseType);

    for (const entryType of required) {
      const key  = ruleKey(course.courseType, course.creditTheory, course.creditLab, entryType);
      const rule = ruleByKey.get(key);
      if (!rule) {
        missingRules.push(
          `course #${course.courseId} (${course.courseType}, T${course.creditTheory}L${course.creditLab}, ${entryType} — REQUIRED)`
        );
        continue;
      }
      for (let i = 0; i < rule.sessionsPerWeek; i++) {
        units.push(makeUnit(assignment, course.courseId, entryType, rule, i));
      }
    }

    for (const entryType of optional) {
      const key  = ruleKey(course.courseType, course.creditTheory, course.creditLab, entryType);
      const rule = ruleByKey.get(key);
      if (!rule) continue; // optional — no rule means no tutorial sessions for this course
      for (let i = 0; i < rule.sessionsPerWeek; i++) {
        units.push(makeUnit(assignment, course.courseId, entryType, rule, i));
      }
    }
  }

  if (missingRules.length > 0) {
    throw new SchedulerInputError(
      `Missing required CourseSessionRule entries for: ${missingRules.join('; ')}. ` +
      'Create the session rules in the Course Session Rules page before running.'
    );
  }
  if (units.length === 0) {
    throw new SchedulerInputError(
      'No schedulable units could be derived. Ensure all assigned courses are active ' +
      'and have matching CourseSessionRule entries.'
    );
  }

  // ── Build roomCandidates map ───────────────────────────────────────────────
  // O(unique(roomTypeRequired × enrollmentCount) × rooms): cache prevents redundant
  // room-list construction for units with identical type+capacity requirements.

  const roomCandidates   = new Map<string, number[]>();
  const roomListCache    = new Map<string, number[]>(); // (roomTypeRequired:minCap) → roomIds

  for (const unit of units) {
    const section  = sectionMap.get(unit.sectionId);
    const minCap   = section?.enrollmentCount ?? 0;
    const cacheKey = `${unit.roomTypeRequired}:${minCap}`;

    let candidateList = roomListCache.get(cacheKey);
    if (candidateList === undefined) {
      candidateList = [];
      for (const room of rawRooms) {
        if (
          room.isActive &&
          room.capacity >= minCap &&
          roomTypeMatches(unit.roomTypeRequired, room.roomType as RoomType)
        ) {
          candidateList.push(room.roomId);
        }
      }
      roomListCache.set(cacheKey, candidateList);
    }
    roomCandidates.set(unit.id, candidateList);
  }

  // ── Normalize invalid hints to null ───────────────────────────────────────
  // O(units): after all maps are built, replace impossible hints so the engine
  // never receives a hint it cannot use.

  for (const unit of units) {
    if (unit.hintFacultyId !== null) {
      const workload   = effectiveWorkload.get(unit.hintFacultyId);
      const isActive   = activeFacultyIds.has(unit.hintFacultyId);
      const hasExpert  = (qualifiedFaculty.get(unit.courseId) ?? []).includes(unit.hintFacultyId);
      if (!isActive || workload?.contractExpired || !hasExpert) {
        unit.hintFacultyId = null;
      }
    }

    if (unit.hintRoomId !== null) {
      const candidatesForUnit = roomCandidates.get(unit.id) ?? [];
      if (!candidatesForUnit.includes(unit.hintRoomId)) {
        unit.hintRoomId = null;
      }
    }
  }

  // ── Solvability checks ─────────────────────────────────────────────────────
  // Detect impossible situations before spending any time in the GA loop.

  // Check 1: every unit must have at least one candidate room and qualified faculty
  const unsolvableUnits: string[] = [];
  for (const unit of units) {
    const rooms   = roomCandidates.get(unit.id) ?? [];
    const faculty = qualifiedFaculty.get(unit.courseId) ?? [];
    if (rooms.length === 0 || faculty.length === 0) {
      unsolvableUnits.push(unit.id);
    }
  }
  if (unsolvableUnits.length > 0) {
    throw new SchedulerInputError(
      `${unsolvableUnits.length} schedulable unit(s) have no valid room or qualified faculty. ` +
      'Review room types, faculty expertise, and workload policies. ' +
      `Affected: ${unsolvableUnits.slice(0, 5).join(', ')}${unsolvableUnits.length > 5 ? '...' : ''}`
    );
  }

  // Check 2: every unit's duration must have at least one matching slot
  const unmatchedDurations = new Set<number>();
  for (const unit of units) {
    if ((slotsByDuration.get(unit.durationMins) ?? []).length === 0) {
      unmatchedDurations.add(unit.durationMins);
    }
  }
  if (unmatchedDurations.size > 0) {
    const missing = Array.from(unmatchedDurations).join(', ');
    throw new SchedulerInputError(
      `No active time slots exist for the following required durations (minutes): ${missing}. ` +
      'Create time slots matching these durations in the Time Slots page before running.'
    );
  }

  // ── Build soft weights map ─────────────────────────────────────────────────
  // O(softConfigs): global defaults first, then session-specific overrides.
  // fitness.ts uses: softWeights.get(name) ?? 0 for any unconfigured constraint.
  //
  // Runtime validation: constraintName comes from a VarChar(80) DB column with no
  // enum constraint, so any string is technically storable. We validate each name
  // against the known SoftConstraintName members and warn on unknown values so
  // admin configuration mistakes surface in server logs rather than being silently
  // ignored. Unknown names are skipped — they would never be read by any get() call.
  // SOFT_CONSTRAINT_NAMES is the single source of truth for valid names (exported from types.ts).
  // Weights are clamped to [0, 100] regardless of DB contents, preserving the dominance
  // invariant (hardViolationPenalty > max total soft penalty) even if the API is bypassed.
  const softWeights = new Map<SoftConstraintName, number>();
  for (const cfg of rawSoftConfigs) {        // pass 1: global defaults (sessionId=null)
    if (cfg.sessionId === null) {
      if (!(SOFT_CONSTRAINT_NAMES as readonly string[]).includes(cfg.constraintName)) {
        console.warn(`[Scheduler] Unknown soft constraint name in global config: "${cfg.constraintName}" — skipped`);
        continue;
      }
      softWeights.set(cfg.constraintName as SoftConstraintName, Math.min(100, Math.max(0, Number(cfg.weight))));
    }
  }
  for (const cfg of rawSoftConfigs) {        // pass 2: session-specific overrides
    if (cfg.sessionId === sessionId) {
      if (!(SOFT_CONSTRAINT_NAMES as readonly string[]).includes(cfg.constraintName)) {
        console.warn(`[Scheduler] Unknown soft constraint name in session #${sessionId} config: "${cfg.constraintName}" — skipped`);
        continue;
      }
      softWeights.set(cfg.constraintName as SoftConstraintName, Math.min(100, Math.max(0, Number(cfg.weight))));
    }
  }

  // ── Build unitMap and unitIndex ──────────────────────────────────────────────
  // O(units) each. Both maps are built in a single pass over units[].
  //
  // unitMap:   unitId → SchedulableUnit   for O(1) gene-to-unit resolution.
  // unitIndex: unitId → original position in units[]
  //   The engine sorts units by placement difficulty during greedy initialisation
  //   but must write each resulting gene into chromosome[originalIndex] so that
  //   chromosome[i].unitId === units[i].id holds for all i (position invariant).
  //   O(1) lookup here avoids the O(n) indexOf() call that would otherwise be
  //   needed inside createGreedyChromosome at every gene placement.

  const unitMap   = new Map<string, SchedulableUnit>();
  const unitIndex = new Map<string, number>();
  for (let i = 0; i < units.length; i++) {
    unitMap.set(units[i].id, units[i]);
    unitIndex.set(units[i].id, i);
  }

  // ── Assemble final SchedulerMaps ───────────────────────────────────────────

  const maps: SchedulerMaps = {
    qualifiedFaculty,
    roomCandidates,
    slotsByDuration,
    facultyAvailabilityMap,
    effectiveWorkload,
    softWeights,
    slotById,
    sectionById:      sectionMap,
    roomById,
    activeFacultyIds,
    courseById:       courseMap,
    unitIndex,
    unitMap,
  };

  return {
    sessionId:     session.sessionId,
    termId:        session.termId,
    termStartDate: academicTerm.startDate,
    algorithm:     session.algorithm,
    slots,
    units,
    maps,
  };
}

// ── Factory helper ────────────────────────────────────────────────────────────

/** Create one SchedulableUnit from an assignment + rule + session index. */
function makeUnit(
  assignment: {
    assignmentId:          number;
    sessionId:             number;
    sectionId:             number;
    courseId:              number;
    facultyId:             number | null;
    roomId:                number | null;
    respectsFacultyPolicy: boolean;
  },
  courseId:  number,
  entryType: 'theory' | 'lab' | 'tutorial',
  rule:      SchedulerRule,
  index:     number,
): SchedulableUnit {
  return {
    id:                    schedulableUnitId(assignment.assignmentId, entryType, index),
    assignmentId:          assignment.assignmentId,
    sessionId:             assignment.sessionId,
    sectionId:             assignment.sectionId,
    courseId,
    entryType,
    durationMins:          rule.durationMins,
    roomTypeRequired:      rule.roomTypeRequired,
    // Hints are set here from DB values; invalid hints are normalized to null
    // in the post-expansion normalization pass below.
    hintFacultyId:         assignment.facultyId,
    hintRoomId:            assignment.roomId,
    respectsFacultyPolicy: assignment.respectsFacultyPolicy,
  };
}