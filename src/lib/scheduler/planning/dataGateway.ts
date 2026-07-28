/**
 * src/lib/scheduler/planning/dataGateway.ts
 *
 * Shared data-fetching layer for the scheduler's planning module.
 *
 * Milestone 3 (Planning redesign): this file is a pure extraction of
 * loader.ts's existing Phase A / Phase B Prisma queries and two of its
 * in-memory resolver builders. It introduces NO new business logic and
 * changes NO behavior — every query, select clause, and filter condition
 * below is copied verbatim from the pre-Milestone-3 loader.ts.
 *
 * Why this exists: loadSchedulerData() (loader.ts) and the upcoming
 * preRunValidator (Milestone 5) both need the same raw data and the same
 * "qualified faculty" / "effective workload" resolution logic. Without
 * this shared module, that logic would have to be written twice — and if
 * the two copies ever drifted apart, the validator could report a session
 * as valid while the GA then fails on data the validator never checked,
 * or vice versa. Extracting it once and having both callers use it makes
 * that class of bug structurally impossible rather than merely unlikely.
 *
 * ── What stayed in loader.ts (deliberately NOT moved here) ──────────────
 * The fail-fast throws (SchedulerInputError), the schedulable-unit
 * expansion loop, the per-unit room-candidate matching, hint
 * normalization, and the solvability checks are all still in loader.ts,
 * unchanged. Those are intrinsically tied to the unit-construction flow
 * and are NOT reused by the validator in Milestone 3 — moving them here
 * would be a change in scope, not a pure extraction, and would increase
 * regression risk in the highest-risk file in the entire scheduler.
 * This gateway is deliberately validation-agnostic: it fetches and
 * returns raw data. It never throws. Callers decide what "invalid" means.
 */

import { prisma } from '@/lib/prisma';
import type { Prisma } from '@prisma/client';
import type { EffectiveWorkload } from '../types';

// ── Raw data bundle ────────────────────────────────────────────────────────────

/**
 * Everything loadSchedulerData()'s Phase A + Phase B queries return,
 * bundled into one object. Field names and shapes are identical to the
 * local variables the original inline Promise.all calls produced.
 */
export interface SchedulerRawData {
  session: {
    sessionId: number;
    termId:    number;
    status:    string;
    algorithm: string;
  } | null;

  rawAssignments: {
    assignmentId:          number;
    sessionId:              number;
    sectionId:              number;
    courseId:               number;
    facultyId:              number | null;
    roomId:                 number | null;
    isElective:             boolean;
    isRepeat:               boolean;
    respectsFacultyPolicy:  boolean;
    overrideNotes:          string | null;
  }[];

  rawSlots: {
    slotId:       number;
    dayOfWeek:    string;
    startTime:    Date;
    endTime:      Date;
    durationMins: number;
    isActive:     boolean;
  }[];

  rawRooms: {
    roomId:     number;
    roomType:   string;
    capacity:   number;
    isActive:   boolean;
    buildingId: number;
  }[];

  rawFaculty: {
    facultyId:      number;
    maxWeeklyHours: number;
    isActive:       boolean;
  }[];

  rawSoftConfigs: {
    sessionId:      number | null;
    constraintName: string;
    weight:         Prisma.Decimal;
  }[];

  academicTerm: {
    termId:    number;
    startDate: Date;
    endDate:   Date;
  } | null;

  rawRules: {
    ruleId:           number;
    courseType:       string;
    creditTheory:     number;
    creditLab:        number;
    entryType:        string;
    sessionsPerWeek:  number;
    durationMins:     number;
    roomTypeRequired: string;
  }[];

  rawSections: {
    sectionId:       number;
    curriculumId:    number;
    semesterNumber:  number;
    enrollmentCount: number;
    shift:           string;
    isActive:        boolean;
  }[];

  rawCourses: {
    courseId:     number;
    courseType:   string;
    creditTheory: number;
    creditLab:    number;
    isActive:     boolean;
  }[];

  rawAvailability: {
    facultyId:        number;
    slotId:           number;
    availabilityType: string;
  }[];

  rawExpertise: {
    facultyId: number;
    courseId:  number;
  }[];

  rawWorkloadPolicies: {
    facultyId:        number;
    maxWeeklyHours:   number | null;
    maxCoursesPerSem: number | null;
    contractEnd:      Date | null;
  }[];
}

/**
 * Fetches every row loadSchedulerData() needs, in the same two-phase
 * shape as the original inline queries (Phase A parallel, Phase B
 * parallel-but-scoped-to-Phase-A-results). Never throws — if the
 * session doesn't exist, Phase B is skipped and the bundle's
 * `academicTerm`/Phase-B arrays come back empty. Callers (loader.ts,
 * preRunValidator.ts) are responsible for deciding what missing/empty
 * data means.
 *
 * @param sessionId — the SchedulingSession to load data for
 */
export async function fetchSchedulerRawData(sessionId: number): Promise<SchedulerRawData> {

  // ══ Phase A: parallel independent queries ══════════════════════════════════
  // Copied verbatim from loader.ts — same select clauses, same filters.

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

  // If the session doesn't exist, there is no termId to scope Phase B with.
  // Return an empty bundle — loader.ts's existing `if (!session) throw`
  // fires on the very next line after calling this gateway, so Phase B
  // never needed to run in that case anyway (behavior-preserving: the
  // original code never reached Phase B without a valid session either).
  if (!session) {
    return {
      session: null,
      rawAssignments, rawSlots, rawRooms, rawFaculty, rawSoftConfigs,
      academicTerm: null,
      rawRules: [], rawSections: [], rawCourses: [],
      rawAvailability: [], rawExpertise: [], rawWorkloadPolicies: [],
    };
  }

  // ── Derive ID sets from assignments for scoped Phase B queries ─────────────
  // Copied verbatim from loader.ts.

  const assignedSectionIds = Array.from(new Set(rawAssignments.map((a) => a.sectionId)));
  const assignedCourseIds  = Array.from(new Set(rawAssignments.map((a) => a.courseId)));
  const activeFacultyIdArr = rawFaculty.map((f) => f.facultyId);

  // ══ Phase B: parallel queries scoped to Phase A results ═════════════════════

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

    // CourseSessionRule — entire table (see loader.ts header for fetch-all rationale)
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

  return {
    session, rawAssignments, rawSlots, rawRooms, rawFaculty, rawSoftConfigs,
    academicTerm, rawRules, rawSections, rawCourses,
    rawAvailability, rawExpertise, rawWorkloadPolicies,
  };
}

// ── Shared resolvers ───────────────────────────────────────────────────────────
//
// Pure functions extracted verbatim from loader.ts's map-building section.
// Both loader.ts and the future preRunValidator (Milestone 5) call these,
// so the two can never silently disagree about who is qualified to teach
// a course or what a faculty member's effective workload ceiling is.

/**
 * Resolves each active faculty member's effective workload ceiling:
 * a FacultyWorkloadPolicy override if one exists, otherwise the
 * faculty's own base maxWeeklyHours. Also determines contract expiry
 * relative to the academic term's start date.
 *
 * Copied verbatim from loader.ts's "Build EffectiveWorkload map" section.
 */
export function resolveEffectiveWorkload(
  rawFaculty:          SchedulerRawData['rawFaculty'],
  rawWorkloadPolicies: SchedulerRawData['rawWorkloadPolicies'],
  termStartDate:       Date,
): Map<number, EffectiveWorkload> {
  const policyByFacultyId = new Map<number, SchedulerRawData['rawWorkloadPolicies'][number]>();
  for (const p of rawWorkloadPolicies) {
    policyByFacultyId.set(p.facultyId, p);
  }

  const effectiveWorkload = new Map<number, EffectiveWorkload>();
  for (const f of rawFaculty) {
    const policy         = policyByFacultyId.get(f.facultyId);
    const maxWeeklyHours = policy?.maxWeeklyHours ?? f.maxWeeklyHours;
    const contractExpired =
      policy?.contractEnd != null && policy.contractEnd < termStartDate;

    effectiveWorkload.set(f.facultyId, {
      facultyId:        f.facultyId,
      maxWeeklyHours,
      maxCoursesPerSem: policy?.maxCoursesPerSem ?? null,
      contractExpired,
    });
  }
  return effectiveWorkload;
}

/**
 * Resolves, for each course ID in `assignedCourseIds`, the list of
 * active, non-expired faculty IDs qualified to teach it (i.e. having a
 * FacultyCourseExpertise row for that course).
 *
 * Copied verbatim from loader.ts's "Build qualifiedFaculty map" section.
 */
export function resolveQualifiedFaculty(
  assignedCourseIds:  number[],
  rawExpertise:       SchedulerRawData['rawExpertise'],
  effectiveWorkload:  Map<number, EffectiveWorkload>,
): Map<number, number[]> {
  const expertiseByCourse = new Map<number, Set<number>>();
  for (const e of rawExpertise) {
    let set = expertiseByCourse.get(e.courseId);
    if (!set) {
      set = new Set();
      expertiseByCourse.set(e.courseId, set);
    }
    set.add(e.facultyId);
  }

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
  return qualifiedFaculty;
}