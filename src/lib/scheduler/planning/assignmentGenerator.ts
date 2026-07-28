/**
 * src/lib/scheduler/planning/assignmentGenerator.ts
 *
 * Milestone 4 (Planning redesign): automatically derives the
 * SectionCourseAssignment rows a scheduling session needs, from the
 * curriculum, instead of requiring an admin to create them by hand.
 *
 * ── What this does ───────────────────────────────────────────────────────────
 * For every section that belongs to the session's academic term, looks up
 * the courses required by that section's (curriculumId, semesterNumber)
 * via CurriculumCourse, and inserts one SectionCourseAssignment row per
 * (section, course) pair that doesn't already have one for this session.
 * Inserted rows have facultyId=null, roomId=null, source='AUTO' — the GA
 * selects a qualified faculty member and a candidate room at runtime
 * (loader.ts already supports null hints; nothing about that changed).
 *
 * ── Idempotency ───────────────────────────────────────────────────────────────
 * This is the ONLY generation entry point — there is no separate
 * "Regenerate" concept. Calling this function on a session that already
 * has all its assignments is a safe no-op (0 rows created). Calling it
 * after a new section is added mid-term inserts only the new section's
 * rows. It NEVER updates or deletes an existing row, regardless of that
 * row's source — an admin's manual edit (source='MANUAL') is never
 * touched, and neither is a previously auto-generated row, because there
 * is nothing about an existing AUTO row this function would ever want to
 * change (facultyId/roomId start null and stay null until an admin edits
 * them, at which point the PATCH endpoint flips source to MANUAL —
 * Milestone 7).
 *
 * ── Section-inclusion rule ───────────────────────────────────────────────────
 * If this session's term has ANY sections tagged with it (termId matches),
 * this function uses ONLY those sections (strict — this is what prevents
 * one term's sections from silently leaking into another term's run once
 * real term-tagging is in use). If NO sections are tagged for this
 * specific term, it falls back to sections that have no term set at all
 * (termId IS NULL) — never a section explicitly tagged for some other
 * term. The check is scoped to this session's own term, not the whole
 * table, so one term's tagging status can never silently affect a
 * different term's session (see assignmentGenerator.ts for the failure
 * scenario a table-wide check would have caused).
 */

import { prisma } from '@/lib/prisma';

// ── Result shape ──────────────────────────────────────────────────────────────

export interface AssignmentGenerationResult {
  sessionId:            number;
  termId:                number;
  /** True if the table-wide fallback (all active sections) was used. */
  usedFallback:          boolean;
  sectionsConsidered:    number;
  /** Distinct courses across all considered sections' curricula. */
  coursesConsidered:     number;
  /**
   * Assignments that already existed for this session before this call.
   * NOTE: this is a raw count of existing rows — it does not verify that
   * each row still matches the current curriculum. If a course was
   * removed from CurriculumCourse after an assignment for it was
   * generated, that row is still counted here (the generator never
   * deletes rows — see the idempotency contract above). Detecting and
   * reporting such stale rows is the preRunValidator's job (Milestone 5),
   * not this function's — this function only ever adds missing rows.
   */
  assignmentsExisting:   number;
  /** Newly inserted rows (source='AUTO'). */
  assignmentsCreated:    number;
  /** assignmentsExisting + assignmentsCreated — same raw-count caveat as assignmentsExisting. */
  assignmentsTotal:      number;
  /**
   * Sections whose (curriculumId, semesterNumber) had zero matching
   * CurriculumCourse rows — nothing could be derived for them. Reported
   * so the caller (or the future preRunValidator) can surface this as a
   * data-completeness issue rather than it silently producing fewer
   * assignments than expected.
   */
  sectionsWithNoCourses: { sectionId: number; curriculumId: number; semesterNumber: number }[];
}

export class AssignmentGenerationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AssignmentGenerationError';
  }
}

// ── Main entry point ─────────────────────────────────────────────────────────

/**
 * Generates any missing SectionCourseAssignment rows for a session. Safe
 * to call multiple times — only inserts rows for (section, course) pairs
 * that don't already have an assignment. Never modifies or deletes an
 * existing row.
 *
 * @param sessionId — the SchedulingSession to generate assignments for
 * @throws AssignmentGenerationError if the session doesn't exist
 */
export async function generateMissingAssignments(
  sessionId: number,
): Promise<AssignmentGenerationResult> {

  // ── Resolve the session's term ───────────────────────────────────────────
  const session = await prisma.schedulingSession.findUnique({
    where:  { sessionId },
    select: { sessionId: true, termId: true },
  });
  if (!session) {
    throw new AssignmentGenerationError(`Scheduling session #${sessionId} not found`);
  }

  // ── Determine section-inclusion rule ─────────────────────────────────────
  // Scoped to THIS session's term, not the whole table. A table-wide check
  // ("has any term anywhere ever been tagged") would make this session's
  // outcome depend on whether an unrelated admin tagged sections for a
  // completely different term — if Term X's sections are legitimately
  // untagged but Term Y's sections (elsewhere) are tagged, a table-wide
  // check would wrongly force strict mode here and silently return zero
  // sections. Checking only this term's own tagging status avoids that.
  const sectionsTaggedForThisTerm = await prisma.section.count({
    where: { termId: session.termId },
  });
  const usedFallback = sectionsTaggedForThisTerm === 0;

  const sections = await prisma.section.findMany({
    where: usedFallback
      // Fallback only ever sweeps in genuinely untagged sections
      // (termId: null) — never a section explicitly tagged for some
      // other term. This is what keeps the fallback safe even when
      // other terms in the same database are fully tagged: it can
      // never accidentally pull in Term Y's sections while generating
      // for Term X.
      ? { isActive: true, termId: null }
      : { termId: session.termId, isActive: true },
    select: {
      sectionId:      true,
      curriculumId:   true,
      semesterNumber: true,
    },
  });

  if (sections.length === 0) {
    return {
      sessionId,
      termId:                session.termId,
      usedFallback,
      sectionsConsidered:    0,
      coursesConsidered:     0,
      assignmentsExisting:   0,
      assignmentsCreated:    0,
      assignmentsTotal:      0,
      sectionsWithNoCourses: [],
    };
  }

  // ── Fetch CurriculumCourse rows for every curriculum these sections use ──
  // Fetched broadly (all courses for the curricula involved, not filtered
  // by semesterNumber in the query) and matched in memory below — the same
  // "fetch the small table, filter in memory" pattern already used for
  // CourseSessionRule in the scheduler loader, since a curriculum's course
  // list is small (~40 rows for an 8-semester program).
  const curriculumIds = Array.from(new Set(sections.map((s) => s.curriculumId)));

  const curriculumCourses = await prisma.curriculumCourse.findMany({
    where:  { curriculumId: { in: curriculumIds } },
    select: { curriculumId: true, courseId: true, semesterNumber: true, isElective: true },
  });

  // Index: (curriculumId, semesterNumber) → [{ courseId, isElective }]
  // No deduplication needed here: CurriculumCourse has @@id([curriculumId,
  // courseId]) — a composite primary key — so MySQL structurally cannot
  // store two rows with the same (curriculumId, courseId) pair. This
  // query can never return a duplicate (curriculumId, courseId) tuple.
  const coursesByCurriculumSemester = new Map<string, { courseId: number; isElective: boolean }[]>();
  for (const cc of curriculumCourses) {
    const key = `${cc.curriculumId}:${cc.semesterNumber}`;
    const arr = coursesByCurriculumSemester.get(key) ?? [];
    arr.push({ courseId: cc.courseId, isElective: cc.isElective });
    coursesByCurriculumSemester.set(key, arr);
  }

  // ── Fetch assignments that already exist for this session ────────────────
  // Used to determine which (sectionId, courseId) pairs still need a row.
  const existingAssignments = await prisma.sectionCourseAssignment.findMany({
    where:  { sessionId },
    select: { sectionId: true, courseId: true },
  });
  const existingKeys = new Set(
    existingAssignments.map((a) => `${a.sectionId}:${a.courseId}`),
  );

  // ── Build the target list and the set of missing rows ────────────────────
  const allCourseIds = new Set<number>();
  const sectionsWithNoCourses: AssignmentGenerationResult['sectionsWithNoCourses'] = [];
  const toCreate: {
    sessionId:  number;
    sectionId:  number;
    courseId:   number;
    isElective: boolean;
    source:     'AUTO';
  }[] = [];

  for (const section of sections) {
    const key     = `${section.curriculumId}:${section.semesterNumber}`;
    const courses = coursesByCurriculumSemester.get(key) ?? [];

    if (courses.length === 0) {
      sectionsWithNoCourses.push({
        sectionId:      section.sectionId,
        curriculumId:   section.curriculumId,
        semesterNumber: section.semesterNumber,
      });
      continue;
    }

    for (const course of courses) {
      allCourseIds.add(course.courseId);
      const assignmentKey = `${section.sectionId}:${course.courseId}`;
      if (!existingKeys.has(assignmentKey)) {
        toCreate.push({
          sessionId,
          sectionId:  section.sectionId,
          courseId:   course.courseId,
          isElective: course.isElective,
          source:     'AUTO',
        });
      }
    }
  }

  // ── Insert missing rows ───────────────────────────────────────────────────
  // skipDuplicates is a safety net against a concurrent call racing this
  // one — the client-side filter above already excludes rows that existed
  // at read time, but the @@unique([sessionId, sectionId, courseId])
  // constraint is the actual source of truth for "does this row exist."
  let assignmentsCreated = 0;
  if (toCreate.length > 0) {
    const result = await prisma.sectionCourseAssignment.createMany({
      data:           toCreate,
      skipDuplicates: true,
    });
    assignmentsCreated = result.count;
  }

  return {
    sessionId,
    termId:              session.termId,
    usedFallback,
    sectionsConsidered:  sections.length,
    coursesConsidered:   allCourseIds.size,
    assignmentsExisting: existingKeys.size,
    assignmentsCreated,
    assignmentsTotal:    existingKeys.size + assignmentsCreated,
    sectionsWithNoCourses,
  };
}