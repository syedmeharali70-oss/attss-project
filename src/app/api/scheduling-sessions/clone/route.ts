/**
 * src/app/api/scheduling-sessions/clone/route.ts
 *
 * POST /api/scheduling-sessions/clone
 *
 * Copies SectionCourseAssignment rows and/or session-specific
 * SoftConstraintConfig rows from a source session into a target session.
 *
 * ── Design intent ─────────────────────────────────────────────────────────────
 * The clone operation allows an administrator to replicate a fully configured
 * session into a fresh pending session — for example, to run the same
 * assignment set under a different algorithm, or to carry last term's setup
 * forward as a starting point for the new term.
 *
 * The target session MUST already exist before calling this endpoint.
 * This endpoint never creates sessions; it only populates an existing one.
 *
 * ── Milestone 7 (Planning redesign): upsert semantics ───────────────────────
 * Previously this endpoint was insert-only and REQUIRED the target session
 * to have zero existing assignments before cloning could proceed at all
 * (a hard 409 otherwise). That precondition made this endpoint effectively
 * unusable after Milestone 4: a "pending" target session now commonly
 * already has AUTO-generated assignment rows populated automatically, so
 * almost every realistic clone attempt would have hit that guard.
 *
 * The empty-target precondition is removed. Cloning now upserts against
 * whatever already exists in the target, one row at a time, using the
 * existing @@unique([sessionId, sectionId, courseId]) key:
 *   - If no row exists at that (section, course) key: INSERT, source='COPY'.
 *   - If a row exists and its source is 'MANUAL': SKIP — never overwritten,
 *     never downgraded back to 'COPY'. An admin's manual edit is permanent
 *     until they change it themselves.
 *   - If a row exists and its source is 'AUTO' or 'COPY': UPDATE it with the
 *     cloned values, source='COPY'. Neither AUTO nor COPY represents a
 *     deliberate admin decision, so refreshing them from the clone source
 *     is safe.
 *
 * ── Source session status rules ───────────────────────────────────────────────
 * Allowed source statuses: pending, completed, failed, published.
 * Blocked: running — the scheduler is actively reading and potentially
 *   modifying the session's data. Reading SCAs mid-run risks capturing a
 *   partially-modified set.
 *
 * ── Assignment filtering (active-entity rules) ────────────────────────────────
 * Each source SectionCourseAssignment is evaluated against the current state
 * of all referenced entities (section, course, faculty, room, curriculum).
 * Entity data is batch-loaded in a single parallel query set — no N+1.
 *
 * SKIP the entire assignment if:
 *   • Section is inactive or not found
 *   • Course is inactive or not found
 *   • Course is no longer in the section's curriculum (CurriculumCourse missing)
 *
 * CLEAR the hint to null (but carry the assignment) if:
 *   • Faculty is set but is inactive, OR
 *   • Faculty is set but has no FacultyCourseExpertise for this course
 *   • Room is set but is inactive
 *
 * This maximises the number of usable assignments cloned while ensuring
 * every row written to the target is immediately valid for the generator.
 *
 * ── Constraint config cloning ─────────────────────────────────────────────────
 * Only rows with sessionId IS NOT NULL are cloned (session-specific overrides).
 * Global templates (sessionId IS NULL) are excluded — they already apply
 * to every session automatically via the scheduler loader's two-pass resolution.
 * Cloning them would silently shadow the global with an identical session-specific
 * copy, defeating the purpose of global templates. This part is unchanged by
 * Milestone 7 — constraint configs have no MANUAL/AUTO/COPY provenance concept.
 *
 * ── Authorization ─────────────────────────────────────────────────────────────
 * ADMIN only. Covered by the existing '/api/scheduling-sessions': ['ADMIN']
 * prefix entry in src/middleware.ts — no new entry required.
 */

import { NextRequest, NextResponse } from 'next/server';
import { prisma }                    from '@/lib/prisma';
import { writeAuditLog }             from '@/lib/auditService';
import { cloneSessionSchema, formatZodErrors } from '@/lib/validation';

// ── POST handler ──────────────────────────────────────────────────────────────

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    // ── 1. Extract authenticated userId ───────────────────────────────────
    const rawUserId = request.headers.get('x-user-id');
    const userId    = rawUserId ? parseInt(rawUserId, 10) : NaN;
    if (!rawUserId || isNaN(userId)) {
      return NextResponse.json(
        { success: false, message: 'Authentication required' },
        { status: 401 },
      );
    }

    // ── 2. Parse and validate request body ────────────────────────────────
    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, message: 'Request body must be valid JSON' },
        { status: 400 },
      );
    }

    const parsed = cloneSessionSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(parsed.error) },
        { status: 400 },
      );
    }

    const { sourceSessionId, targetSessionId, cloneAssignments, cloneConstraintConfigs } =
      parsed.data;

    // ── 2. Load both sessions in parallel ─────────────────────────────────
    const [sourceSession, targetSession] = await Promise.all([
      prisma.schedulingSession.findUnique({
        where:  { sessionId: sourceSessionId },
        select: { sessionId: true, status: true, termId: true },
      }),
      prisma.schedulingSession.findUnique({
        where:  { sessionId: targetSessionId },
        select: { sessionId: true, status: true },
      }),
    ]);

    // ── 3. Source session must exist ──────────────────────────────────────
    if (!sourceSession) {
      return NextResponse.json(
        { success: false, message: `Source session #${sourceSessionId} not found` },
        { status: 404 },
      );
    }

    // ── 4. Source session must not be running ─────────────────────────────
    // The scheduler actively reads and modifies SCAs during a run.
    // Reading from a running session risks capturing a mid-flight partial state.
    if (sourceSession.status === 'running') {
      return NextResponse.json(
        {
          success: false,
          message: `Source session #${sourceSessionId} is currently running. ` +
                   'Wait for it to complete before cloning.',
        },
        { status: 409 },
      );
    }

    // ── 5. Target session must exist ──────────────────────────────────────
    if (!targetSession) {
      return NextResponse.json(
        { success: false, message: `Target session #${targetSessionId} not found` },
        { status: 404 },
      );
    }

    // ── 6. Target session must be pending ─────────────────────────────────
    if (targetSession.status !== 'pending') {
      return NextResponse.json(
        {
          success: false,
          message: `Target session #${targetSessionId} cannot receive cloned data. ` +
                   `Current status is '${targetSession.status}'; only 'pending' sessions can be cloned into.`,
        },
        { status: 409 },
      );
    }

    // ── 7. Execute clone in a single transaction ──────────────────────────
    // Milestone 7: the previous "target must be empty" guard has been
    // removed — see file header. Upsert semantics below make it safe (and
    // necessary) to clone into a target that already has assignments.
    const result = await prisma.$transaction(async (tx) => {
      let assignmentsCloned       = 0;
      let assignmentsUpdated      = 0;
      let assignmentsSkipped      = 0;
      let assignmentsSkippedManual = 0;
      let constraintConfigsCloned = 0;

      // ── Assignment cloning ─────────────────────────────────────────────
      if (cloneAssignments) {
        // Step 1: Load all source assignments.
        const sourceAssignments = await tx.sectionCourseAssignment.findMany({
          where:  { sessionId: sourceSessionId },
          select: {
            sectionId:             true,
            courseId:              true,
            facultyId:             true,
            roomId:                true,
            isElective:            true,
            isRepeat:              true,
            respectsFacultyPolicy: true,
            overrideNotes:         true,
          },
        });

        if (sourceAssignments.length > 0) {
          // Step 2: Collect unique IDs for batch loading.
          const sectionIds  = [...new Set(sourceAssignments.map((a) => a.sectionId))];
          const courseIds   = [...new Set(sourceAssignments.map((a) => a.courseId))];
          const facultyIds  = [
            ...new Set(
              sourceAssignments
                .map((a) => a.facultyId)
                .filter((id): id is number => id !== null),
            ),
          ];
          const roomIds = [
            ...new Set(
              sourceAssignments
                .map((a) => a.roomId)
                .filter((id): id is number => id !== null),
            ),
          ];

          // Step 3A: Batch-load entity data that depends only on the collected IDs.
          // Four queries in parallel — no N+1.
          const [sections, courses, faculties, rooms] = await Promise.all([
            tx.section.findMany({
              where:  { sectionId: { in: sectionIds } },
              select: { sectionId: true, curriculumId: true, isActive: true },
            }),
            tx.course.findMany({
              where:  { courseId: { in: courseIds } },
              select: { courseId: true, isActive: true },
            }),
            facultyIds.length > 0
              ? tx.faculty.findMany({
                  where:  { facultyId: { in: facultyIds } },
                  select: { facultyId: true, isActive: true },
                })
              : Promise.resolve([]),
            roomIds.length > 0
              ? tx.room.findMany({
                  where:  { roomId: { in: roomIds } },
                  select: { roomId: true, isActive: true },
                })
              : Promise.resolve([]),
          ]);

          // Step 3B: Now that sections are resolved, derive their curriculumIds.
          // CurriculumCourse and FacultyCourseExpertise depend on section data
          // so they must be fetched after Step 3A completes.
          const activeCurriculumIds = [...new Set(
            sections.filter((s) => s.isActive).map((s) => s.curriculumId),
          )];

          const [curriculumCourses, expertise] = await Promise.all([
            // CurriculumCourse: only pairs reachable from active sections.
            activeCurriculumIds.length > 0
              ? tx.curriculumCourse.findMany({
                  where: {
                    curriculumId: { in: activeCurriculumIds },
                    courseId:     { in: courseIds },
                  },
                  select: { curriculumId: true, courseId: true },
                })
              : Promise.resolve([]),
            // FacultyCourseExpertise: only relevant pairs.
            facultyIds.length > 0
              ? tx.facultyCourseExpertise.findMany({
                  where: {
                    facultyId: { in: facultyIds },
                    courseId:  { in: courseIds },
                  },
                  select: { facultyId: true, courseId: true },
                })
              : Promise.resolve([]),
          ]);

          // Step 4: Build O(1) lookup structures.
          const sectionMap = new Map(sections.map((s) => [s.sectionId, s]));
          const courseMap  = new Map(courses.map((c) => [c.courseId, c]));
          const facultyMap = new Map(faculties.map((f) => [f.facultyId, f]));
          const roomMap    = new Map(rooms.map((r) => [r.roomId, r]));

          // Set key: "curriculumId:courseId" — O(1) membership test.
          const curriculumCourseSet = new Set(
            curriculumCourses.map((cc) => `${cc.curriculumId}:${cc.courseId}`),
          );
          // Set key: "facultyId:courseId" — O(1) expertise test.
          const expertiseSet = new Set(
            expertise.map((e) => `${e.facultyId}:${e.courseId}`),
          );

          // Step 4B (Milestone 7): load existing target assignments, keyed
          // by (sectionId, courseId), so each valid source row can be
          // routed to insert / update / skip-manual below. One query,
          // reused for every row — no N+1.
          const existingTargetAssignments = await tx.sectionCourseAssignment.findMany({
            where:  { sessionId: targetSessionId },
            select: { assignmentId: true, sectionId: true, courseId: true, source: true },
          });
          const existingByKey = new Map(
            existingTargetAssignments.map((a) => [`${a.sectionId}:${a.courseId}`, a]),
          );

          // Step 5: Apply active-entity filtering rules to each assignment,
          // then route each surviving row to insert / update / skip-manual.
          const toInsert: Array<{
            sessionId:             number;
            sectionId:             number;
            courseId:              number;
            facultyId:             number | null;
            roomId:                number | null;
            isElective:            boolean;
            isRepeat:              boolean;
            respectsFacultyPolicy: boolean;
            overrideNotes:         string | null;
            source:                'COPY';
          }> = [];

          const toUpdate: Array<{
            assignmentId:          number;
            facultyId:             number | null;
            roomId:                number | null;
            isElective:            boolean;
            isRepeat:              boolean;
            respectsFacultyPolicy: boolean;
            overrideNotes:         string | null;
          }> = [];

          for (const a of sourceAssignments) {
            const section = sectionMap.get(a.sectionId);
            const course  = courseMap.get(a.courseId);

            // ── SKIP: section inactive or missing ─────────────────────────
            if (!section || !section.isActive) {
              assignmentsSkipped++;
              continue;
            }

            // ── SKIP: course inactive or missing ──────────────────────────
            if (!course || !course.isActive) {
              assignmentsSkipped++;
              continue;
            }

            // ── SKIP: course not in section's curriculum ───────────────────
            if (!curriculumCourseSet.has(`${section.curriculumId}:${a.courseId}`)) {
              assignmentsSkipped++;
              continue;
            }

            // ── CLEAR faculty hint if inactive or lacks expertise ──────────
            let resolvedFacultyId: number | null = a.facultyId;
            if (a.facultyId !== null) {
              const faculty = facultyMap.get(a.facultyId);
              const hasExpertise = expertiseSet.has(`${a.facultyId}:${a.courseId}`);
              if (!faculty || !faculty.isActive || !hasExpertise) {
                resolvedFacultyId = null;  // clear hint — do not skip the row
              }
            }

            // ── CLEAR room hint if inactive ───────────────────────────────
            let resolvedRoomId: number | null = a.roomId;
            if (a.roomId !== null) {
              const room = roomMap.get(a.roomId);
              if (!room || !room.isActive) {
                resolvedRoomId = null;     // clear hint — do not skip the row
              }
            }

            // ── Route: insert / update / skip-manual (Milestone 7) ────────
            const existingTarget = existingByKey.get(`${a.sectionId}:${a.courseId}`);

            if (existingTarget && existingTarget.source === 'MANUAL') {
              // Never overwritten, never downgraded back to COPY.
              assignmentsSkippedManual++;
              continue;
            }

            if (existingTarget) {
              // Existing row is AUTO or COPY — safe to refresh.
              toUpdate.push({
                assignmentId:          existingTarget.assignmentId,
                facultyId:             resolvedFacultyId,
                roomId:                resolvedRoomId,
                isElective:            a.isElective,
                isRepeat:              a.isRepeat,
                respectsFacultyPolicy: a.respectsFacultyPolicy,
                overrideNotes:         a.overrideNotes,
              });
              continue;
            }

            toInsert.push({
              sessionId:             targetSessionId,
              sectionId:             a.sectionId,
              courseId:              a.courseId,
              facultyId:             resolvedFacultyId,
              roomId:                resolvedRoomId,
              isElective:            a.isElective,
              isRepeat:              a.isRepeat,
              respectsFacultyPolicy: a.respectsFacultyPolicy,
              overrideNotes:         a.overrideNotes,
              source:                'COPY',
            });
          }

          // Step 6a: Bulk-insert new rows.
          // skipDuplicates is a safety net against any theoretical race on
          // the @@unique([sessionId, sectionId, courseId]) constraint
          // between the existingByKey read above and this insert.
          if (toInsert.length > 0) {
            const inserted = await tx.sectionCourseAssignment.createMany({
              data:           toInsert,
              skipDuplicates: true,
            });
            assignmentsCloned = inserted.count;
          }

          // Step 6b: Update existing AUTO/COPY rows individually — each
          // row has different cloned values, so this cannot be a single
          // bulk call the way the insert path can.
          for (const u of toUpdate) {
            await tx.sectionCourseAssignment.update({
              where: { assignmentId: u.assignmentId },
              data: {
                facultyId:             u.facultyId,
                roomId:                u.roomId,
                isElective:            u.isElective,
                isRepeat:              u.isRepeat,
                respectsFacultyPolicy: u.respectsFacultyPolicy,
                overrideNotes:         u.overrideNotes,
                source:                'COPY',
              },
            });
          }
          assignmentsUpdated = toUpdate.length;
        }
      }

      // ── Constraint config cloning ──────────────────────────────────────
      if (cloneConstraintConfigs) {
        // Only session-specific rows (sessionId IS NOT NULL).
        // Global templates (sessionId IS NULL) already apply to the target
        // session automatically — cloning them would shadow the global with
        // a session-specific copy of identical value, defeating the template system.
        const sourceConfigs = await tx.softConstraintConfig.findMany({
          where:  { sessionId: sourceSessionId },
          select: {
            constraintName: true,
            weight:         true,
            description:    true,
            isActive:       true,
          },
        });

        if (sourceConfigs.length > 0) {
          const inserted = await tx.softConstraintConfig.createMany({
            data: sourceConfigs.map((c) => ({
              sessionId:      targetSessionId,
              constraintName: c.constraintName,
              weight:         c.weight,
              description:    c.description,
              isActive:       c.isActive,
            })),
            skipDuplicates: true,  // @@unique([sessionId, constraintName])
          });
          constraintConfigsCloned = inserted.count;
        }
      }

      return {
        assignmentsCloned,
        assignmentsUpdated,
        assignmentsSkipped,
        assignmentsSkippedManual,
        constraintConfigsCloned,
      };
    });

    // Best-effort audit write — after the primary transaction commits.
    await writeAuditLog({
      entityType:  'scheduling_session',
      entityId:    targetSessionId,
      action:      'clone',
      performedBy: userId,
      termId:      sourceSession.termId,
      sessionId:   targetSessionId,
      metadata:    { sourceSessionId, cloneAssignments, cloneConstraintConfigs },
    });

    return NextResponse.json({
      success: true,
      data: {
        targetSessionId,
        assignmentsCloned:        result.assignmentsCloned,
        assignmentsUpdated:       result.assignmentsUpdated,
        assignmentsSkipped:       result.assignmentsSkipped,
        assignmentsSkippedManual: result.assignmentsSkippedManual,
        constraintConfigsCloned:  result.constraintConfigsCloned,
      },
    });

  } catch (error) {
    console.error('POST /api/scheduling-sessions/clone error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to clone session' },
      { status: 500 },
    );
  }
}