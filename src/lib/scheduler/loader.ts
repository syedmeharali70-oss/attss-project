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
 * ── Milestone 3 note (Planning redesign) ────────────────────────────────────
 * The raw Prisma queries (Phase A / Phase B) and two of the map-builders
 * (effectiveWorkload, qualifiedFaculty) have moved to
 * ./planning/dataGateway.ts, so the upcoming preRunValidator (Milestone 5)
 * can reuse the exact same data-fetching and resolution logic instead of
 * reimplementing it. This is a pure extraction — every select clause,
 * filter, and computation below is unchanged from before Milestone 3.
 * The fail-fast throws, schedulable-unit expansion, per-unit room
 * matching, hint normalization, and solvability checks all remain here,
 * unchanged, because they are intrinsically tied to this file's unit-
 * construction flow and are not (yet) reused elsewhere.
 *
 * ── Loading phases ───────────────────────────────────────────────────────────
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
 * ── CourseSessionRule fetch strategy ─────────────────────────────────────────
 * The CourseSessionRule table has at most 4 (courseTypes) × ~6 (credit combos)
 * × 3 (entryTypes) = 72 rows in any schema. In practice far fewer (<20).
 * Fetching all rows is cheaper than building a Prisma OR-array of four-column
 * tuples. The table is filtered in memory via ruleByKey after loading.
 *
 * ── Shift-based slot filtering ───────────────────────────────────────────────
 * TimeSlot has no shift field in the schema — a window's shift compatibility
 * is derived from its start time (see isWindowCompatibleWithShift in
 * utils.ts), not stored on the row itself. section.shift is loaded onto
 * SchedulerSection here and enforced as a hard filter on candidate windows
 * in findBestPlacement and mutateSingleGene (engine.ts) — an EVENING
 * section's candidate windows never include a morning-starting one in the
 * first place, rather than being scored down after the fact.
 *
 * ── Soft weight contract ─────────────────────────────────────────────────────
 * softWeights only contains constraints with isActive=true records in the DB.
 * Missing keys are treated as weight=0 by the fitness function (no penalty).
 * Fitness.ts uses: softWeights.get(name) ?? 0
 */

import type {
  SchedulerInput,
  SchedulerMaps,
  SchedulerSection,
  SchedulerCourse,
  SchedulerRoom,
  SchedulerSlot,
  SchedulerRule,
  SchedulableUnit,
  AvailabilityType,
  RoomType,
  RoomTypeRequired,
  SoftConstraintName,
} from './types';
import { SchedulerInputError, SOFT_CONSTRAINT_NAMES } from './types';
import { fromTimeDate, ruleKey, schedulableUnitId, roomTypeMatches, getEntryTypesForCourse, toMins, buildCompositeWindows } from './utils';
import {
  fetchSchedulerRawData,
  resolveEffectiveWorkload,
  resolveQualifiedFaculty,
} from './planning/dataGateway';

// ── Room type compatibility ──────────────────────────────────────────────────

// roomTypeMatches() moved to ./utils.ts (Milestone 5 cleanup) — imported above,
// shared with preRunValidator.ts so the two can never define this rule differently.

// ── Entry type expansion ─────────────────────────────────────────────────────

/**
 * Returns { required, optional } entry type lists for a given CourseType.
 * Moved to ./utils.ts (Milestone 5 cleanup) — imported above, shared with
 * preRunValidator.ts. See utils.ts for the full docstring.
 */

// ── Main loader ───────────────────────────────────────────────────────────────

/**
 * Loads all data for a scheduling session and returns a complete SchedulerInput.
 *
 * @param sessionId — the SchedulingSession to load (must be status='running')
 * @throws SchedulerInputError for unsolvable or misconfigured input data
 */
export async function loadSchedulerData(sessionId: number): Promise<SchedulerInput> {

  // ── Fetch all raw data via the shared gateway ──────────────────────────────
  // Milestone 3: this single call replaces the previously-inline Phase A /
  // Phase B Promise.all blocks. The gateway performs the exact same queries
  // in the exact same order; nothing below this line changed as a result.

  const {
    session,
    rawAssignments,
    rawSlots,
    rawRooms,
    rawFaculty,
    rawSoftConfigs,
    academicTerm,
    rawRules,
    rawSections,
    rawCourses,
    rawAvailability,
    rawExpertise,
    rawWorkloadPolicies,
  } = await fetchSchedulerRawData(sessionId);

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

  // ── Derive assignedCourseIds ─────────────────────────────────────────────────
  // Same computation the gateway performs internally to scope its own Phase B
  // queries; recomputed here because loader.ts needs it for the resolver call
  // below. (assignedSectionIds is not recomputed here — it was only ever used
  // to scope the gateway's internal Section query, which the gateway now does
  // on its own; loader.ts has no other use for that array.)

  const assignedCourseIds = Array.from(new Set(rawAssignments.map((a) => a.courseId)));

  if (!academicTerm) {
    throw new SchedulerInputError(
      `Academic term #${session.termId} not found for session #${sessionId}`
    );
  }

  // ── Convert @db.Time(0) Date objects to HH:MM strings ───────────────────────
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

  // ── Build index maps for raw data ───────────────────────────────────────────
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

  // ── Build EffectiveWorkload map ──────────────────────────────────────────────
  // Milestone 3: delegated to the shared resolver in dataGateway.ts. Same
  // computation as before (policy override ?? faculty base; contract expiry
  // relative to the academic term's start date) — just no longer duplicated
  // inline here.

  const effectiveWorkload = resolveEffectiveWorkload(rawFaculty, rawWorkloadPolicies, academicTerm.startDate);

  // ── Build faculty availability map ──────────────────────────────────────────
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

  // ── Build qualifiedFaculty map ────────────────────────────────────────────────
  // Milestone 3: delegated to the shared resolver in dataGateway.ts. Same
  // computation as before (courseId → active, non-expired experts).

  const qualifiedFaculty = resolveQualifiedFaculty(assignedCourseIds, rawExpertise, effectiveWorkload);

  // ── Build activeFacultyIds set ───────────────────────────────────────────────
  // O(faculty): Set<number> of all active, non-expired faculty IDs.
  // Used by the engine for O(1) membership tests.

  const activeFacultyIds = new Set<number>();
  for (const f of rawFaculty) {
    const workload = effectiveWorkload.get(f.facultyId);
    if (workload && !workload.contractExpired) {
      activeFacultyIds.add(f.facultyId);
    }
  }

  // ── Build composite placement windows from atomic TimeSlots ────────────────
  // Atomic-slot architecture: `slots` now holds only 30-minute atomic
  // TimeSlot rows (no more whole-block or 60-minute rows). A unit needing
  // durationMins=N*30 is placed into a "composite window" of N consecutive,
  // same-day atomic slots, rather than a single matching-duration TimeSlot
  // row. This is what makes 60/90/120/150/180-minute sessions all
  // representable without ever creating overlapping TimeSlot rows in the
  // database — including 90 minutes specifically, which a 60-minute atomic
  // grid could never represent (90 is not divisible by 60, but is by 30).
  //
  // Construction itself now lives in utils.ts's buildCompositeWindows() —
  // extracted from here so preRunValidator.ts can call the exact same
  // logic for its own preflight duration check, instead of maintaining a
  // second, separate implementation that can silently drift out of sync
  // with this one (which is exactly what had happened: preRunValidator.ts
  // was still checking raw TimeSlot.durationMins values directly, a check
  // that can never succeed once every active TimeSlot is a uniform
  // 30-minute atomic row).

  const { slotsByDuration, windowByStartAndDuration } = buildCompositeWindows(slots);

  // ── Build slotById and roomById index maps ───────────────────────────────────

  const slotById = new Map<number, SchedulerSlot>();     // O(slots)
  for (const s of slots) slotById.set(s.slotId, s);

  const roomById = new Map<number, SchedulerRoom>();     // O(rooms)
  for (const r of rawRooms) {
    roomById.set(r.roomId, { roomId: r.roomId, roomType: r.roomType as RoomType, capacity: r.capacity, isActive: r.isActive, buildingId: r.buildingId });
  }

  // ── Expand assignments into schedulable units ────────────────────────────────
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

  // ── Build roomCandidates map ──────────────────────────────────────────────────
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

  // ── Normalize invalid hints to null ───────────────────────────────────────────
  // O(units): after all maps are built, replace impossible hints so the engine
  // never receives a hint it cannot use.

  for (const unit of units) {
    if (unit.hintFacultyId !== null) {
      const workload   = effectiveWorkload.get(unit.hintFacultyId);
      const isActive   = activeFacultyIds.has(unit.hintFacultyId);
      const hasExpert  = (qualifiedFaculty.get(unit.courseId) ?? []).includes(unit.hintFacultyId);
      if (!isActive || workload?.contractExpired || !hasExpert) {
        (unit as { hintFacultyId: number | null }).hintFacultyId = null;
      }
    }

    if (unit.hintRoomId !== null) {
      const candidatesForUnit = roomCandidates.get(unit.id) ?? [];
      if (!candidatesForUnit.includes(unit.hintRoomId)) {
        (unit as { hintRoomId: number | null }).hintRoomId = null;
      }
    }
  }

  // ── Solvability checks ────────────────────────────────────────────────────────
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

  // ── Build soft weights map ────────────────────────────────────────────────────
  // O(softConfigs): global defaults first, then session-specific overrides.
  // fitness.ts uses: softWeights.get(name) ?? 0 for any unconfigured constraint.
  //
  // rawSoftConfigs.constraintName is a plain string at the query level (the
  // DB column has no native enum constraint) — validated against the known
  // set of soft constraint names before being used as a Map key, rather than
  // cast unconditionally. A row with an unrecognized name (a typo, a stale
  // row from a removed constraint) is silently skipped here rather than
  // added under a key fitness.ts's softWeights.get(name) could never
  // actually look up.
  const validSoftNames = new Set<string>(SOFT_CONSTRAINT_NAMES);

  const softWeights = new Map<SoftConstraintName, number>();
  for (const cfg of rawSoftConfigs) {        // pass 1: global defaults (sessionId=null)
    if (cfg.sessionId === null && validSoftNames.has(cfg.constraintName)) {
      softWeights.set(cfg.constraintName as SoftConstraintName, Number(cfg.weight));
    }
  }
  for (const cfg of rawSoftConfigs) {        // pass 2: session-specific overrides
    if (cfg.sessionId === sessionId && validSoftNames.has(cfg.constraintName)) {
      softWeights.set(cfg.constraintName as SoftConstraintName, Number(cfg.weight));
    }
  }

  // ── Build unitIndex ────────────────────────────────────────────────────────
  // Maps each unit's id to its position in the original `units` array.
  // engine.ts's createGreedyChromosome sorts units by placement difficulty
  // for the ORDER it processes them in, but must still write each gene into
  // the chromosome at the unit's ORIGINAL index, since evaluateFitness reads
  // chromosome[i] expecting units[i]. This map is what makes that lookup
  // O(1) instead of a linear indexOf() scan per unit.
  const unitIndex = new Map<string, number>();
  units.forEach((u, i) => unitIndex.set(u.id, i));

  // ── Build unitMap ──────────────────────────────────────────────────────────
  // Maps each unit's id to the unit itself. fitness.ts's evaluateFitness
  // uses this to detect genes referencing an invalid/missing unitId
  // (unitMap.has(gene.unitId)) and to look up unit details during
  // constraint checks — see its own doc comment: "from input.maps.unitMap
  // (built once by loader.ts)".
  const unitMap = new Map<string, SchedulableUnit>();
  units.forEach((u) => unitMap.set(u.id, u));

  // ── Assemble final SchedulerMaps ──────────────────────────────────────────────

  const maps: SchedulerMaps = {
    qualifiedFaculty,
    roomCandidates,
    slotsByDuration,
    windowByStartAndDuration,
    facultyAvailabilityMap,
    effectiveWorkload,
    softWeights,
    slotById,
    sectionById:      sectionMap,
    roomById,
    activeFacultyIds,
    // courseById reuses courseMap — already built above (line ~180) for
    // unit construction, but never previously exposed on the returned
    // maps object even though SchedulerMaps declares it as required.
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