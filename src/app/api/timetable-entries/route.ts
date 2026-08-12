/**
 * src/app/api/timetable-entries/route.ts
 *
 * GET /api/timetable-entries?sessionId=X
 *
 * Returns the complete set of TimetableEntry rows for a scheduling session,
 * together with a session summary header. All relational data (section, course,
 * faculty, room, slot, constraint violations) is resolved and flattened into
 * a single-level object per entry so that Phase 23 (Export Layer) can consume
 * this endpoint without any structural transformation.
 *
 * ── Design constraints ──────────────────────────────────────────────────────
 * • READ-ONLY. The scheduler (writer.ts) is the sole writer of TimetableEntry.
 * • NO filter query params. All entries for the session are returned. The admin
 *   UI applies client-side filtering in React from the cached full dataset.
 *   Phase 22 consumer endpoints will use server-side filtering with different
 *   query shapes — that is a different concern.
 * • The flat entry response shape is a VERSIONED CONTRACT. Fields may be added
 *   additively in future phases but must NEVER be renamed or removed. Phase 23
 *   depends on these field names as CSV/Excel column headers.
 * • slot.startTime and slot.endTime arrive from Prisma as JavaScript Date objects
 *   (@db.Time(0)) and are converted to "HH:MM" strings via fromTimeDate() before
 *   being included in the response.
 * • Default ordering: Monday → Saturday, then by startTime, then by sectionLabel.
 *   DayOfWeek is a Prisma enum that sorts alphabetically if left to Prisma, so
 *   the correct day ordering is applied in the application layer after fetching.
 *
 * ── Response envelope ────────────────────────────────────────────────────────
 * Consistent with all prior phases:
 *   GET success:  { success: true, data: { session, entries, count } }
 *   Error:        { success: false, message: string }
 *
 * ── Authorization ────────────────────────────────────────────────────────────
 * ADMIN only (registered in src/middleware.ts routeAccess).
 */

import { NextRequest, NextResponse } from 'next/server';
import { prisma }                    from '@/lib/prisma';
import { timetableSessionParamSchema, formatZodErrors } from '@/lib/validation';
import { fromTimeDate, addMinutesToTime, resolveSessionDurationMins } from '@/lib/scheduler/utils';

// ── Day ordering ─────────────────────────────────────────────────────────────
// Prisma sorts DayOfWeek enum values alphabetically (Friday < Monday < Saturday…).
// This constant provides the correct chronological order for a timetable view.
const DAY_ORDER: Record<string, number> = {
  Monday:    0,
  Tuesday:   1,
  Wednesday: 2,
  Thursday:  3,
  Friday:    4,
  Saturday:  5,
};

// ── GET handler ───────────────────────────────────────────────────────────────

export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    // ── Parse + validate query params ───────────────────────────────────────
    const { searchParams } = new URL(request.url);
    const rawParams        = { sessionId: searchParams.get('sessionId') ?? undefined };

    const parsed = timetableSessionParamSchema.safeParse(rawParams);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(parsed.error) },
        { status: 400 },
      );
    }
    const { sessionId } = parsed.data;

    // ── Fetch entries + session summary in parallel ─────────────────────────
    const [rawEntries, session, latestRunAudit] = await Promise.all([
      prisma.timetableEntry.findMany({
        where: { sessionId },
        select: {
          entryId:      true,
          sessionId:    true,
          entryType:    true,
          isOverride:   true,
          durationMins: true, // entry's own snapshotted duration — null for pre-atomic-migration entries
          section: {
            select: {
              sectionId:      true,
              sectionLabel:   true,
              semesterNumber: true,
              shift:          true,
              curriculum: {
                select: {
                  versionLabel: true,
                  program: { select: { code: true, name: true } },
                },
              },
            },
          },
          course: {
            select: {
              courseId:   true,
              code:       true,
              name:       true,
              courseType: true,
            },
          },
          faculty: {
            select: {
              facultyId:    true,
              fullName:     true,
              employeeCode: true,
            },
          },
          room: {
            select: {
              roomId:     true,
              roomNumber: true,
              roomType:   true,
              building: { select: { code: true, name: true } },
            },
          },
          slot: {
            select: {
              slotId:      true,
              dayOfWeek:   true,
              startTime:   true,
              endTime:     true,
              durationMins: true,
            },
          },
          constraintViolations: {
            select: {
              violationId:   true,
              severity:      true,
              violationType: true,
              description:   true,
            },
          },
        },
        // Prisma orders by startTime and sectionLabel within each day.
        // The day ordering is applied below in application code.
        orderBy: [
          { slot: { startTime: 'asc' } },
          { section: { sectionLabel: 'asc' } },
        ],
      }),

      prisma.schedulingSession.findUnique({
        where:  { sessionId },
        select: {
          sessionId:       true,
          status:          true,
          algorithm:       true,
          fitnessScore:    true,
          hardViolations:  true,
          softViolations:  true,
          generationCount: true,
          startedAt:       true,
          finishedAt:      true,
          term: { select: { termId: true, label: true } },
        },
      }),

      // Validation warningCount isn't persisted as a SchedulingSession column —
      // it only exists inside the audit entry the run endpoint writes. Most
      // recent session_run entry for this session; metadata shape may vary
      // (dry-run entries have a different planningSummary shape), so the
      // warningCount is read defensively below, not assumed present.
      prisma.auditLog.findFirst({
        where:   { sessionId, action: 'session_run' },
        orderBy: { performedAt: 'desc' },
        select:  { metadata: true },
      }),
    ]);

    // ── Session not found ────────────────────────────────────────────────────
    if (!session) {
      return NextResponse.json(
        { success: false, message: `Scheduling session #${sessionId} not found` },
        { status: 404 },
      );
    }

    // ── Flatten entries ──────────────────────────────────────────────────────
    // Each Prisma result is expanded into a single-level object.
    // slot.startTime and slot.endTime are @db.Time(0) fields that Prisma returns
    // as JavaScript Date objects; fromTimeDate() converts them to "HH:MM" strings.
    // This flat shape is the versioned contract for Phase 23 exports.
    const entries = rawEntries.map((e) => ({
      // ── Identity ─────────────────────────────────────────────────────────
      entryId:    e.entryId,
      sessionId:  e.sessionId,
      entryType:  e.entryType,
      isOverride: e.isOverride,

      // ── Section ──────────────────────────────────────────────────────────
      sectionId:             e.section.sectionId,
      sectionLabel:          e.section.sectionLabel,
      semesterNumber:        e.section.semesterNumber,
      shift:                 e.section.shift,

      // ── Program (via curriculum) ──────────────────────────────────────────
      programCode:           e.section.curriculum.program.code,
      programName:           e.section.curriculum.program.name,
      curriculumVersionLabel: e.section.curriculum.versionLabel,

      // ── Course ────────────────────────────────────────────────────────────
      courseId:   e.course.courseId,
      courseCode: e.course.code,
      courseName: e.course.name,
      courseType: e.course.courseType,

      // ── Faculty ───────────────────────────────────────────────────────────
      facultyId:           e.faculty.facultyId,
      facultyFullName:     e.faculty.fullName,
      facultyEmployeeCode: e.faculty.employeeCode,

      // ── Room ──────────────────────────────────────────────────────────────
      roomId:       e.room.roomId,
      roomNumber:   e.room.roomNumber,
      roomType:     e.room.roomType,
      buildingCode: e.room.building.code,
      buildingName: e.room.building.name,

      // ── Time slot ─────────────────────────────────────────────────────────
      // e.slot.slotId is the STARTING atomic slot only. e.slot.durationMins
      // is always 60 (every atomic TimeSlot is 60 min) and is NOT this
      // session's true length — resolveSessionDurationMins applies the
      // correct fallback: entry.durationMins for post-migration entries,
      // slot.durationMins only for historical (pre-migration) ones.
      slotId:      e.slot.slotId,
      dayOfWeek:   e.slot.dayOfWeek,
      // fromTimeDate converts Prisma's Date object for @db.Time(0) to "HH:MM".
      // Prisma types @db.Time(0) fields as Date in typed findMany selects — no cast needed.
      startTime:   fromTimeDate(e.slot.startTime),
      endTime:     addMinutesToTime(fromTimeDate(e.slot.startTime), resolveSessionDurationMins(e.durationMins, e.slot.durationMins)),
      durationMins: resolveSessionDurationMins(e.durationMins, e.slot.durationMins),

      // ── Constraint violations on this entry ───────────────────────────────
      violations: e.constraintViolations.map((v) => ({
        violationId:   v.violationId,
        severity:      v.severity,
        violationType: v.violationType,
        description:   v.description,
      })),
    }));

    // ── Apply correct day ordering ───────────────────────────────────────────
    // Prisma's enum sort is alphabetical; we need Monday → Saturday.
    // After sorting within Prisma by (startTime, sectionLabel), we apply the
    // day ordering as the primary stable sort key here.
    entries.sort((a, b) => {
      const dayDiff = (DAY_ORDER[a.dayOfWeek] ?? 9) - (DAY_ORDER[b.dayOfWeek] ?? 9);
      if (dayDiff !== 0) return dayDiff;
      const timeDiff = a.startTime.localeCompare(b.startTime);   // HH:MM → lexicographic = chronological
      if (timeDiff !== 0) return timeDiff;
      return a.sectionLabel.localeCompare(b.sectionLabel);
    });

    // ── Build session summary ────────────────────────────────────────────────
    // executionTimeMs is derived from startedAt and finishedAt; null when either is absent.
    const executionTimeMs =
      session.startedAt && session.finishedAt
        ? session.finishedAt.getTime() - session.startedAt.getTime()
        : null;

    // metadata is a loosely-typed Json field — every level is checked before
    // use rather than assumed present. null when no session_run audit entry
    // exists yet, or when its metadata doesn't have the expected shape.
    const auditMetadata = latestRunAudit?.metadata as
      | { planningSummary?: { warningCount?: unknown } }
      | null
      | undefined;
    const rawWarningCount = auditMetadata?.planningSummary?.warningCount;
    const validationWarningCount = typeof rawWarningCount === 'number' ? rawWarningCount : null;

    const sessionSummary = {
      sessionId:       session.sessionId,
      status:          session.status,
      algorithm:       session.algorithm,
      fitnessScore:    session.fitnessScore,
      hardViolations:  session.hardViolations,
      softViolations:  session.softViolations,
      generationCount: session.generationCount,
      executionTimeMs,
      validationWarningCount,
      term: {
        termId: session.term.termId,
        label:  session.term.label,
      },
    };

    return NextResponse.json({
      success: true,
      data: {
        session: sessionSummary,
        entries,
        count:   entries.length,
      },
    });

  } catch (error) {
    console.error('GET /api/timetable-entries error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to fetch timetable entries' },
      { status: 500 },
    );
  }
}