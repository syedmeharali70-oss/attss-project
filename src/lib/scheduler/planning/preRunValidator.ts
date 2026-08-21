/**
 * src/lib/scheduler/planning/preRunValidator.ts
 *
 * Milestone 5 (Planning redesign): comprehensive, non-throwing validation
 * of a scheduling session's readiness to run the GA.
 *
 * ── Contract ──────────────────────────────────────────────────────────────────
 *   - NEVER throws. Every problem is reported as a PlanningIssue in the
 *     returned PlanningReport, not as an exception.
 *   - NEVER modifies data. Every query in this file is a read (findMany /
 *     findUnique / count). There is no create/update/delete/upsert call
 *     anywhere in this module.
 *   - NEVER calls the assignment generator. This file does not import
 *     from assignmentGenerator.ts and does not know it exists. If a
 *     session has zero assignments, that is reported as a blocking issue
 *     — it is not silently fixed by generating rows. Whether to generate
 *     is a decision for the caller (the future planningOrchestrator, or
 *     an admin clicking "Generate Assignments" directly), never for the
 *     validator.
 *   - Assignment generation and validation are two separate concerns
 *     with two separate files and no shared mutation path between them.
 *
 * ── Why this file does its own section/curriculum queries instead of
 *    reusing dataGateway.fetchSchedulerRawData ─────────────────────────────
 * fetchSchedulerRawData()'s Section/Course/Expertise queries are scoped to
 * what's *already referenced by existing assignments* — correct for the
 * loader (which only needs to build units for rows that exist), but wrong
 * for this validator. A session with zero assignments would make those
 * queries return empty arrays, and checks built on empty data would
 * report vacuously "everything is fine" (e.g. "every assigned course has
 * qualified faculty" is trivially true when there are zero assigned
 * courses) — exactly the kind of false-positive this validator exists to
 * prevent. This file queries sections and curriculum coverage broadly
 * (independent of whether assignments exist yet), and reuses only the two
 * genuinely shared, assignment-independent pure resolvers from
 * dataGateway.ts (resolveEffectiveWorkload, resolveQualifiedFaculty) —
 * the same functions the loader uses, so this validator's faculty checks
 * can never disagree with what the GA will actually see.
 *
 * ── Shared scheduler helpers (Milestone 5 cleanup) ──────────────────────────
 * roomTypeMatches, getEntryTypesForCourse, and ruleKey are imported from
 * ../utils.ts — the same module loader.ts uses for ruleKey already, and now
 * also for the other two. Previously this file carried its own local copies
 * of roomTypeMatches and getEntryTypesForCourse, duplicating business logic
 * that must never disagree with the scheduler's own rules. That duplication
 * has been removed: both loader.ts and this file now import one definition
 * of each, so they cannot silently drift apart.
 *
 * ── Section-inclusion rule ───────────────────────────────────────────────────
 * Mirrors the assignment generator's own rule exactly (tagged sections
 * for this term if any exist, otherwise untagged active sections as a
 * legacy fallback) so this validator checks readiness for the same
 * section set the generator would actually produce — never a different
 * one. This is a read-only re-derivation of that rule; the generator
 * itself is never imported or called from this file.
 */

import { prisma } from '@/lib/prisma';
import { resolveEffectiveWorkload, resolveQualifiedFaculty } from './dataGateway';
import { roomTypeMatches, getEntryTypesForCourse, ruleKey, buildCompositeWindows, fromTimeDate, toMins } from '../utils';
import type { PlanningReport, PlanningIssue } from './plannerTypes';
import type { RoomTypeRequired, SchedulerSlot } from '../types';

// roomTypeMatches, getEntryTypesForCourse, and ruleKey are now imported from
// ../utils (Milestone 5 cleanup) — the same shared module loader.ts uses.
// This validator no longer carries its own copies of scheduler business
// logic; both files import one definition, so they cannot drift apart.

// ── Main entry point ─────────────────────────────────────────────────────────

/**
 * Validates whether a scheduling session is ready for the GA to run.
 * Always returns a complete PlanningReport — never throws.
 *
 * @param sessionId — the SchedulingSession to validate
 */
export async function validateSessionForRun(sessionId: number): Promise<PlanningReport> {
  const startedAt = Date.now();
  const issues: PlanningIssue[] = [];

  const finish = (statistics: PlanningReport['statistics']): PlanningReport => {
    const blockingCount = issues.filter((i) => i.severity === 'blocking').length;
    const warningCount  = issues.filter((i) => i.severity === 'warning').length;
    return {
      summary: { canProceed: blockingCount === 0, blockingCount, warningCount },
      statistics,
      issues,
      executionTimeMs: Date.now() - startedAt,
    };
  };

  const zeroStats: PlanningReport['statistics'] = {
    sectionsConsidered:    0,
    assignmentsExisting:   0,
    coursesRequired:       0,
    coursesMissingFaculty: 0,
  };

  // ── Session existence ────────────────────────────────────────────────────
  const session = await prisma.schedulingSession.findUnique({
    where:  { sessionId },
    select: { sessionId: true, termId: true },
  });
  if (!session) {
    issues.push({
      severity:        'blocking',
      category:        'section',
      message:         `Scheduling session #${sessionId} not found.`,
      suggestedAction: 'Verify the session ID and try again.',
    });
    return finish(zeroStats);
  }
  const termId = session.termId;

  // ── Section tagging state + section set in scope ─────────────────────────
  // Milestone 5 cleanup (Issue 2): previously three separate queries against
  // Section (two counts + a conditional findMany) — the findMany's where
  // clause was identical to one of the counts' whenever usedFallback was
  // false, fetching the same rows twice. Merged into one findMany covering
  // the union of "tagged for this term" and "globally untagged" sections;
  // taggedCount, untaggedCount, and the in-scope section set are all
  // derived from that single result. Same conditions, same results, one
  // query instead of three.
  const candidateSections = await prisma.section.findMany({
    where: {
      isActive: true,
      OR: [{ termId }, { termId: null }],
    },
    select: {
      sectionId:       true,
      curriculumId:    true,
      semesterNumber:  true,
      enrollmentCount: true,
      termId:          true,
    },
  });

  const taggedSections   = candidateSections.filter((s) => s.termId === termId);
  const untaggedSections = candidateSections.filter((s) => s.termId === null);
  const taggedCount      = taggedSections.length;
  const untaggedCount    = untaggedSections.length;

  if (taggedCount > 0 && untaggedCount > 0) {
    issues.push({
      severity:            'blocking',
      category:            'section',
      message:
        'Active sections for this academic term are partially tagged. ' +
        'Some sections belong to the term while others remain untagged. ' +
        'Complete section term tagging before scheduling.',
      suggestedAction:
        `Tag the remaining ${untaggedCount} untagged active section(s) with this term ` +
        'via the Sections page, or confirm they belong to a different term.',
      affectedEntityCount: untaggedCount,
    });
  }

  // ── Section set in scope (mirrors the generator's rule) ──────────────────
  const usedFallback = taggedCount === 0;
  const sections = (usedFallback ? untaggedSections : taggedSections).map((s) => ({
    sectionId:       s.sectionId,
    curriculumId:    s.curriculumId,
    semesterNumber:  s.semesterNumber,
    enrollmentCount: s.enrollmentCount,
  }));

  if (sections.length === 0) {
    issues.push({
      severity:        'blocking',
      category:        'section',
      message:         'No active sections found for this term.',
      suggestedAction: 'Create or tag sections for this term before scheduling.',
    });
    return finish(zeroStats);
  }

  // ── Check: enrollment ─────────────────────────────────────────────────────
  const zeroEnrollmentSections = sections.filter((s) => s.enrollmentCount <= 0);
  if (zeroEnrollmentSections.length > 0) {
    issues.push({
      severity:            'blocking',
      category:            'section',
      message:             `${zeroEnrollmentSections.length} active section(s) have zero or negative enrollment.`,
      suggestedAction:     'Set a valid enrollment count for each section before scheduling.',
      affectedEntityCount: zeroEnrollmentSections.length,
    });
  }

  // ── Curriculum coverage ────────────────────────────────────────────────────
  const curriculumIds = Array.from(new Set(sections.map((s) => s.curriculumId)));
  const curriculumCourses = await prisma.curriculumCourse.findMany({
    where:  { curriculumId: { in: curriculumIds } },
    select: { curriculumId: true, courseId: true, semesterNumber: true },
  });

  const coursesByCurriculumSemester = new Map<string, number[]>();
  for (const cc of curriculumCourses) {
    const key = `${cc.curriculumId}:${cc.semesterNumber}`;
    const arr = coursesByCurriculumSemester.get(key) ?? [];
    arr.push(cc.courseId);
    coursesByCurriculumSemester.set(key, arr);
  }

  const sectionsWithNoCourses: number[] = [];
  const requiredPairs: { sectionId: number; courseId: number }[] = [];
  const requiredCourseIdSet = new Set<number>();

  for (const section of sections) {
    const key     = `${section.curriculumId}:${section.semesterNumber}`;
    const courses = coursesByCurriculumSemester.get(key) ?? [];
    if (courses.length === 0) {
      sectionsWithNoCourses.push(section.sectionId);
      continue;
    }
    for (const courseId of courses) {
      requiredPairs.push({ sectionId: section.sectionId, courseId });
      requiredCourseIdSet.add(courseId);
    }
  }

  if (sectionsWithNoCourses.length > 0) {
    issues.push({
      severity:            'blocking',
      category:            'assignment',
      message:             `${sectionsWithNoCourses.length} section(s) have no CurriculumCourse entries for their semester.`,
      suggestedAction:     'Add CurriculumCourse entries for the affected semester(s) before scheduling.',
      affectedEntityCount: sectionsWithNoCourses.length,
    });
  }

  const requiredCourseIds = Array.from(requiredCourseIdSet);

  // ── Existing assignments for this session ──────────────────────────────────
  // Milestone 5 cleanup (Issue 2): selects facultyId in addition to
  // sectionId/courseId so this single query also serves the workload check
  // further down (previously a second, overlapping findMany against the
  // same table for the same session — see that section for where the
  // reuse happens).
  const existingAssignments = await prisma.sectionCourseAssignment.findMany({
    where:  { sessionId },
    select: { sectionId: true, courseId: true, facultyId: true },
  });
  const existingKeys = new Set(existingAssignments.map((a) => `${a.sectionId}:${a.courseId}`));

  const missingPairs = requiredPairs.filter(
    (p) => !existingKeys.has(`${p.sectionId}:${p.courseId}`),
  );
  if (missingPairs.length > 0) {
    issues.push({
      severity:            'blocking',
      category:            'assignment',
      message:             `${missingPairs.length} required section-course assignment(s) are missing.`,
      suggestedAction:     'Run "Generate Assignments" before scheduling.',
      affectedEntityCount: missingPairs.length,
    });
  }

  // ── Active courses for the required set, and course session rules ──────────
  // One query for each small table, selecting everything every check below
  // needs — no repeated fetches of the same table.
  const [courses, rules, rawFaculty] = await Promise.all([
    prisma.course.findMany({
      where:  { courseId: { in: requiredCourseIds }, isActive: true },
      select: { courseId: true, code: true, courseType: true, creditTheory: true, creditLab: true },
    }),
    prisma.courseSessionRule.findMany({
      select: {
        courseType:       true,
        creditTheory:     true,
        creditLab:        true,
        entryType:        true,
        sessionsPerWeek:  true,
        durationMins:     true,
        roomTypeRequired: true,
      },
    }),
    prisma.faculty.findMany({
      where:  { isActive: true },
      select: { facultyId: true, fullName: true, maxWeeklyHours: true, isActive: true },
    }),
  ]);

  const courseMap = new Map(courses.map((c) => [c.courseId, c]));
  const ruleLookup = new Map(
    rules.map((r) => [ruleKey(r.courseType, r.creditTheory, r.creditLab, r.entryType), r]),
  );

  const inactiveOrMissingCourses = requiredCourseIds.filter((id) => !courseMap.has(id));
  if (inactiveOrMissingCourses.length > 0) {
    issues.push({
      severity:            'blocking',
      category:            'assignment',
      message:             `${inactiveOrMissingCourses.length} required course(s) are inactive or missing.`,
      suggestedAction:     'Reactivate the affected course(s) or update the curriculum before scheduling.',
      affectedEntityCount: inactiveOrMissingCourses.length,
    });
  }

  // ── Faculty workload/expertise data ─────────────────────────────────────────
  const activeFacultyIds = rawFaculty.map((f) => f.facultyId);
  const [academicTerm, workloadPolicies, rawExpertise, allSlots] = await Promise.all([
    prisma.academicTerm.findUnique({
      where:  { termId },
      select: { termId: true, startDate: true, endDate: true },
    }),
    prisma.facultyWorkloadPolicy.findMany({
      where:  { facultyId: { in: activeFacultyIds } },
      select: { facultyId: true, maxWeeklyHours: true, maxCoursesPerSem: true, contractEnd: true },
    }),
    prisma.facultyCourseExpertise.findMany({
      where:  { courseId: { in: requiredCourseIds } },
      select: { facultyId: true, courseId: true },
    }),
    prisma.timeSlot.findMany({
      where:  { isActive: true },
      select: { slotId: true, dayOfWeek: true, startTime: true, endTime: true, durationMins: true },
    }),
  ]);

  if (!academicTerm) {
    issues.push({
      severity:        'blocking',
      category:        'section',
      message:         `Academic term #${termId} not found.`,
      suggestedAction: 'Verify the term exists before scheduling.',
    });
    return finish({
      sectionsConsidered:    sections.length,
      assignmentsExisting:   existingKeys.size,
      coursesRequired:       requiredCourseIds.length,
      coursesMissingFaculty: 0,
    });
  }

  // ── Reuse the shared resolvers — same functions the GA loader uses ────────
  const effectiveWorkload = resolveEffectiveWorkload(rawFaculty, workloadPolicies, academicTerm.startDate);
  const qualifiedFaculty  = resolveQualifiedFaculty(requiredCourseIds, rawExpertise, effectiveWorkload);

  // ── Check: faculty expertise / contract expiry ────────────────────────────
  // A course can have zero qualified faculty for two entirely different
  // reasons: no FacultyCourseExpertise row exists at all, or expertise rows
  // exist but every one of those faculty has an expired contract for this
  // specific term (resolveQualifiedFaculty excludes them — see
  // dataGateway.ts). These require different admin actions (add expertise
  // vs. renew a contract), so they're computed and reported separately —
  // a course is never double-counted across both messages below.
  const coursesMissingFaculty = requiredCourseIds.filter(
    (id) => (qualifiedFaculty.get(id) ?? []).length === 0,
  );

  const fullNameById = new Map(rawFaculty.map((f) => [f.facultyId, (f as { fullName: string }).fullName]));
  const expertiseByCourseRaw = new Map<number, number[]>();
  for (const e of rawExpertise) {
    const arr = expertiseByCourseRaw.get(e.courseId) ?? [];
    arr.push(e.facultyId);
    expertiseByCourseRaw.set(e.courseId, arr);
  }

  // Grouped by faculty member, not by course, since one expired contract
  // can affect several required courses simultaneously.
  const coursesByExpiredFaculty = new Map<number, Set<number>>(); // facultyId -> affected courseIds
  const contractExpiryCourseIds = new Set<number>();
  for (const courseId of coursesMissingFaculty) {
    const expertsForCourse = expertiseByCourseRaw.get(courseId) ?? [];
    if (expertsForCourse.length === 0) continue; // genuinely no expertise at all

    const allExpired = expertsForCourse.every(
      (facultyId) => effectiveWorkload.get(facultyId)?.contractExpired === true,
    );
    if (!allExpired) continue; // some other reason (e.g. inactive faculty) — leave to the generic message

    contractExpiryCourseIds.add(courseId);
    for (const facultyId of expertsForCourse) {
      const set = coursesByExpiredFaculty.get(facultyId) ?? new Set<number>();
      set.add(courseId);
      coursesByExpiredFaculty.set(facultyId, set);
    }
  }

  // Generic "no coverage at all" message — excludes courses already
  // explained by contract expiry above, so nothing is reported twice.
  const genuinelyUncoveredCourses = coursesMissingFaculty.filter(
    (id) => !contractExpiryCourseIds.has(id),
  );
  if (genuinelyUncoveredCourses.length > 0) {
    const labels = genuinelyUncoveredCourses
      .slice(0, 5)
      .map((id) => courseMap.get(id)?.code ?? `#${id}`)
      .join(', ');
    issues.push({
      severity:            'blocking',
      category:            'faculty',
      message:
        `${genuinelyUncoveredCourses.length} required course(s) have no qualified, active faculty: ` +
        `${labels}${genuinelyUncoveredCourses.length > 5 ? ', ...' : ''}.`,
      suggestedAction:     'Add FacultyCourseExpertise entries or activate faculty for the affected course(s).',
      affectedEntityCount: genuinelyUncoveredCourses.length,
    });
  }

  // Contract-expiry-specific messages, one per affected faculty member.
  for (const [facultyId, affectedCourseIds] of coursesByExpiredFaculty) {
    const facultyName  = fullNameById.get(facultyId) ?? `Faculty #${facultyId}`;
    const contractEnd  = workloadPolicies.find((p) => p.facultyId === facultyId)?.contractEnd ?? null;
    const courseLabels = Array.from(affectedCourseIds)
      .slice(0, 5)
      .map((id) => courseMap.get(id)?.code ?? `#${id}`)
      .join(', ');
    issues.push({
      severity: 'blocking',
      category: 'faculty',
      message:
        `${facultyName}'s contract expired` +
        (contractEnd ? ` on ${contractEnd.toISOString().slice(0, 10)}` : '') +
        `, affecting ${affectedCourseIds.size} required course(s): ` +
        `${courseLabels}${affectedCourseIds.size > 5 ? ', ...' : ''}.`,
      suggestedAction:     `Renew ${facultyName}'s contract before scheduling this term.`,
      affectedEntityCount: affectedCourseIds.size,
      affectedEntity:      { type: 'faculty', id: facultyId, label: facultyName },
    });
  }

  // ── Check: faculty availability (warning) ─────────────────────────────────
  // A qualified faculty member marked 'unavailable' for every active slot
  // cannot be scheduled at all — worth surfacing, but not blocking, since
  // other qualified faculty may still cover the course.
  const relevantFacultyIds = Array.from(
    new Set(requiredCourseIds.flatMap((id) => qualifiedFaculty.get(id) ?? [])),
  );
  const rawAvailability = relevantFacultyIds.length > 0
    ? await prisma.facultyAvailability.findMany({
        where:  { facultyId: { in: relevantFacultyIds } },
        select: { facultyId: true, slotId: true, availabilityType: true },
      })
    : [];

  const unavailableByFaculty = new Map<number, Set<number>>();
  for (const a of rawAvailability) {
    if (a.availabilityType !== 'unavailable') continue;
    const set = unavailableByFaculty.get(a.facultyId) ?? new Set<number>();
    set.add(a.slotId);
    unavailableByFaculty.set(a.facultyId, set);
  }
  const fullyUnavailableFaculty = relevantFacultyIds.filter((id) => {
    const unavailableSlots = unavailableByFaculty.get(id);
    return !!unavailableSlots && allSlots.length > 0 && unavailableSlots.size >= allSlots.length;
  });
  if (fullyUnavailableFaculty.length > 0) {
    issues.push({
      severity:            'warning',
      category:            'faculty',
      message:             `${fullyUnavailableFaculty.length} qualified faculty member(s) are marked unavailable for every active time slot.`,
      suggestedAction:     'Review their FacultyAvailability entries — they cannot be scheduled as currently configured.',
      affectedEntityCount: fullyUnavailableFaculty.length,
    });
  }

  // ── Check: faculty workload (warning) ─────────────────────────────────────
  // Sums weekly minutes implied by EXISTING assignments that already have
  // a facultyId set (manually pinned, or from a prior generate/edit
  // cycle) against each faculty's effective cap. A pre-GA sanity signal,
  // not a hard guarantee — the GA re-checks workload as a soft constraint
  // during scheduling regardless of this warning.
  //
  // Milestone 5 cleanup (Issue 2): derived from existingAssignments
  // (already fetched above, now including facultyId) instead of a second
  // findMany against the same table for the same session — same rows,
  // same filter condition, one query instead of two.
  const assignedWithFaculty = existingAssignments.filter((a) => a.facultyId != null);
  const weeklyMinutesByFaculty = new Map<number, number>();
  for (const a of assignedWithFaculty) {
    const course = courseMap.get(a.courseId);
    if (!course || a.facultyId == null) continue;
    const { required } = getEntryTypesForCourse(course.courseType);
    for (const entryType of required) {
      const rule = ruleLookup.get(ruleKey(course.courseType, course.creditTheory, course.creditLab, entryType));
      if (!rule) continue;
      const minutes = rule.sessionsPerWeek * rule.durationMins;
      weeklyMinutesByFaculty.set(a.facultyId, (weeklyMinutesByFaculty.get(a.facultyId) ?? 0) + minutes);
    }
  }
  const overloadedFaculty: number[] = [];
  for (const [facultyId, minutes] of weeklyMinutesByFaculty) {
    const workload = effectiveWorkload.get(facultyId);
    if (workload && minutes / 60 > workload.maxWeeklyHours) {
      overloadedFaculty.push(facultyId);
    }
  }
  if (overloadedFaculty.length > 0) {
    issues.push({
      severity:            'warning',
      category:            'faculty',
      message:             `${overloadedFaculty.length} faculty member(s) already exceed their weekly hour cap based on current assignment hints.`,
      suggestedAction:     'Faculty workload is now a hard constraint — the GA will move sessions away from these faculty members where a qualified alternative exists, rather than allow the overload.',
      affectedEntityCount: overloadedFaculty.length,
    });
  }

  // ── Check: aggregate faculty capacity vs total required teaching hours ─────
  // Distinct from the per-faculty check above, which only looks at faculty
  // members who already have an assignment hint. This checks whether the
  // dataset is mathematically schedulable at all under the hard workload
  // cap, regardless of which specific faculty ends up assigned — total
  // required minutes across every section-course pair that must be
  // scheduled, versus total available capacity across every active,
  // non-contract-expired faculty member. If required exceeds available,
  // no algorithm can produce a fully workload-compliant timetable, and
  // that needs to be surfaced before a run, not discovered as an
  // unexplained stuck GA.
  let totalRequiredMinutes = 0;
  for (const pair of requiredPairs) {
    const course = courseMap.get(pair.courseId);
    if (!course) continue;
    const { required } = getEntryTypesForCourse(course.courseType);
    for (const entryType of required) {
      const rule = ruleLookup.get(ruleKey(course.courseType, course.creditTheory, course.creditLab, entryType));
      if (!rule) continue;
      totalRequiredMinutes += rule.sessionsPerWeek * rule.durationMins;
    }
  }
  let totalAvailableMinutes = 0;
  for (const workload of effectiveWorkload.values()) {
    if (workload.contractExpired) continue;
    totalAvailableMinutes += workload.maxWeeklyHours * 60;
  }
  const requiredHours  = totalRequiredMinutes / 60;
  const availableHours = totalAvailableMinutes / 60;
  if (requiredHours > availableHours) {
    issues.push({
      severity:            'blocking',
      category:            'faculty',
      message:             `Total required teaching hours (${requiredHours.toFixed(0)}h/week) exceed total available faculty capacity ` +
                            `(${availableHours.toFixed(0)}h/week) by ${(requiredHours - availableHours).toFixed(0)}h. ` +
                            `With workload now a hard constraint, no assignment of the current sections to the current faculty pool can avoid a workload violation somewhere.`,
      suggestedAction:     'Add faculty capacity (more faculty, or raise maxWeeklyHours for existing faculty) or reduce the number of sections/courses before running — this is a data limitation the algorithm cannot resolve on its own.',
      affectedEntityCount: requiredPairs.length,
    });
  }

  // ── Check: rooms & capacity ────────────────────────────────────────────────
  const rawRooms = await prisma.room.findMany({
    where:  { isActive: true },
    select: { roomId: true, roomType: true, capacity: true },
  });

  const sectionById = new Map(sections.map((s) => [s.sectionId, s]));
  const roomNeeds = new Map<string, { roomTypeRequired: RoomTypeRequired; minCapacity: number }>();

  for (const pair of requiredPairs) {
    const course  = courseMap.get(pair.courseId);
    const section = sectionById.get(pair.sectionId);
    if (!course || !section) continue;
    const { required } = getEntryTypesForCourse(course.courseType);
    for (const entryType of required) {
      const rule = ruleLookup.get(ruleKey(course.courseType, course.creditTheory, course.creditLab, entryType));
      if (!rule) continue;
      const key = `${rule.roomTypeRequired}:${section.enrollmentCount}`;
      if (!roomNeeds.has(key)) {
        roomNeeds.set(key, { roomTypeRequired: rule.roomTypeRequired, minCapacity: section.enrollmentCount });
      }
    }
  }

  const unmetRoomNeeds: string[] = [];
  for (const need of roomNeeds.values()) {
    const hasMatch = rawRooms.some(
      (r) => r.capacity >= need.minCapacity && roomTypeMatches(need.roomTypeRequired, r.roomType),
    );
    if (!hasMatch) {
      unmetRoomNeeds.push(`${need.roomTypeRequired} (capacity ≥ ${need.minCapacity})`);
    }
  }
  if (unmetRoomNeeds.length > 0) {
    issues.push({
      severity:            'blocking',
      category:            'room',
      message:             `No active room satisfies the following requirement(s): ${unmetRoomNeeds.join('; ')}.`,
      suggestedAction:     'Activate a room of the required type and capacity before scheduling.',
      affectedEntityCount: unmetRoomNeeds.length,
    });
  }

  // ── Check: time slots ──────────────────────────────────────────────────────
  // Fixed: this used to check required durations directly against raw
  // TimeSlot.durationMins values — correct before the atomic-slot
  // migration, when one TimeSlot row was one whole session, but never
  // correct since, because every active TimeSlot is now a uniform 30-min
  // atomic row and no row's own durationMins is ever 60/90/120/150/180.
  // Those only exist as composite windows built from consecutive atomic
  // rows — exactly what buildCompositeWindows (shared with loader.ts, so
  // this can't drift out of sync with it again) computes below.
  const durationsNeeded = new Set<number>();
  for (const pair of requiredPairs) {
    const course = courseMap.get(pair.courseId);
    if (!course) continue;
    const { required } = getEntryTypesForCourse(course.courseType);
    for (const entryType of required) {
      const rule = ruleLookup.get(ruleKey(course.courseType, course.creditTheory, course.creditLab, entryType));
      if (rule) durationsNeeded.add(rule.durationMins);
    }
  }
  const schedulerSlots: SchedulerSlot[] = allSlots.map((s) => {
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
      isActive:     true, // already filtered by the query's where clause
    };
  });
  const { slotsByDuration } = buildCompositeWindows(schedulerSlots);
  const unmatchedDurations = Array.from(durationsNeeded).filter((d) => !slotsByDuration.has(d));
  if (unmatchedDurations.length > 0) {
    issues.push({
      severity:            'blocking',
      category:            'timeslot',
      message:             `No active time slots exist for the following required duration(s) (minutes): ${unmatchedDurations.join(', ')}.`,
      suggestedAction:     'Create time slots matching these durations before scheduling.',
      affectedEntityCount: unmatchedDurations.length,
    });
  }

  // ── Check: course session rules ───────────────────────────────────────────
  const missingRuleCourses: string[] = [];
  for (const course of courses) {
    const { required } = getEntryTypesForCourse(course.courseType);
    for (const entryType of required) {
      const key = ruleKey(course.courseType, course.creditTheory, course.creditLab, entryType);
      if (!ruleLookup.has(key)) {
        missingRuleCourses.push(`${course.code} (${course.courseType}, T${course.creditTheory}L${course.creditLab}, ${entryType})`);
      }
    }
  }
  if (missingRuleCourses.length > 0) {
    issues.push({
      severity:            'blocking',
      category:            'rule',
      message:             `Missing required CourseSessionRule entries for: ${missingRuleCourses.slice(0, 5).join('; ')}${missingRuleCourses.length > 5 ? '...' : ''}.`,
      suggestedAction:     'Create the missing session rules in the Course Session Rules page before scheduling.',
      affectedEntityCount: missingRuleCourses.length,
    });
  }

  // ── Final report ──────────────────────────────────────────────────────────
  return finish({
    sectionsConsidered:    sections.length,
    assignmentsExisting:   existingKeys.size,
    coursesRequired:       requiredCourseIds.length,
    coursesMissingFaculty: coursesMissingFaculty.length,
  });
}