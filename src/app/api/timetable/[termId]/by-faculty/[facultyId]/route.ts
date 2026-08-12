/**
 * src/app/api/timetable/[termId]/by-faculty/[facultyId]/route.ts
 *
 * GET /api/timetable/[termId]/by-faculty/[facultyId]
 *
 * Returns all published timetable entries assigned to a specific faculty member
 * for a given academic term. The term must have a published timetable; if not,
 * the endpoint returns 404 rather than exposing unpublished session data.
 *
 * Authorization: covered by the existing '/api/timetable' middleware entry.
 * FACULTY self-restriction: faculty members may only retrieve their own schedule.
 * The route resolves x-user-id → facultyId and returns 403 on mismatch.
 * ADMIN: may retrieve any faculty member's schedule without restriction.
 *
 * Uses index ix_te_faculty (sessionId, facultyId, slotId).
 * Entry shape matches the published timetable flat contract, minus violations[].
 */

import { NextRequest, NextResponse } from 'next/server';
import { prisma }                    from '@/lib/prisma';
import { consumerTimetableParamSchema,
         formatZodErrors }           from '@/lib/validation';
import { fromTimeDate, addMinutesToTime, resolveSessionDurationMins } from '@/lib/scheduler/utils';

// ── Day ordering ─────────────────────────────────────────────────────────────
// Prisma sorts DayOfWeek alphabetically; this map provides chronological order.
const DAY_ORDER: Record<string, number> = {
  Monday:    0,
  Tuesday:   1,
  Wednesday: 2,
  Thursday:  3,
  Friday:    4,
  Saturday:  5,
};

// ── GET handler ───────────────────────────────────────────────────────────────

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ termId: string; facultyId: string }> },
): Promise<NextResponse> {
  try {
    const { termId: rawTermId, facultyId: rawFacultyId } = await params;
    // ── 1. Validate termId ─────────────────────────────────────────────────
    const termParsed = consumerTimetableParamSchema.safeParse({ termId: rawTermId });
    if (!termParsed.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(termParsed.error) },
        { status: 400 },
      );
    }
    const termId = termParsed.data.termId;

    // ── 2. Validate facultyId ─────────────────────────────────────────────
    const facultyId = parseInt(rawFacultyId, 10);
    if (isNaN(facultyId) || facultyId <= 0) {
      return NextResponse.json(
        { success: false, message: 'facultyId must be a positive integer' },
        { status: 400 },
      );
    }

    // ── 3. FACULTY self-restriction ────────────────────────────────────────
    // x-user-role is uppercase ('FACULTY') — injected by the middleware from the JWT.
    const role = request.headers.get('x-user-role') ?? '';

    if (role === 'FACULTY') {
      const rawUserId = request.headers.get('x-user-id');
      const userId    = rawUserId ? parseInt(rawUserId, 10) : NaN;
      if (!rawUserId || isNaN(userId)) {
        return NextResponse.json(
          { success: false, message: 'Authentication required' },
          { status: 401 },
        );
      }

      // Resolve the caller's facultyId via the 1:1 User → Faculty relation.
      const callerFaculty = await prisma.faculty.findUnique({
        where:  { userId },
        select: { facultyId: true },
      });

      if (!callerFaculty || callerFaculty.facultyId !== facultyId) {
        return NextResponse.json(
          { success: false, message: 'Access denied. Faculty members may only view their own schedule.' },
          { status: 403 },
        );
      }
    }

    // ── 4. Resolve termId → published session ─────────────────────────────
    const published = await prisma.publishedTimetable.findUnique({
      where:  { termId },
      select: {
        sessionId: true,
        term:      { select: { termId: true, label: true } },
      },
    });

    if (!published) {
      return NextResponse.json(
        { success: false, message: `No published timetable found for term #${termId}` },
        { status: 404 },
      );
    }

    // ── 5. Verify the faculty member exists ────────────────────────────────
    const facultyExists = await prisma.faculty.findUnique({
      where:  { facultyId },
      select: { facultyId: true },
    });

    if (!facultyExists) {
      return NextResponse.json(
        { success: false, message: `Faculty #${facultyId} not found` },
        { status: 404 },
      );
    }

    // ── 6. Fetch entries — ix_te_faculty (sessionId, facultyId, slotId) ───
    const rawEntries = await prisma.timetableEntry.findMany({
      where: {
        sessionId: published.sessionId,
        facultyId,
      },
      select: {
        entryId:    true,
        sessionId:  true,
        entryType:  true,
        isOverride: true,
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
            slotId:       true,
            dayOfWeek:    true,
            startTime:    true,
            endTime:      true,
            durationMins: true,
          },
        },
        // constraintViolations intentionally omitted — admin diagnostic data only
      },
      orderBy: [
        { slot: { startTime: 'asc' } },
        { section: { sectionLabel: 'asc' } },
      ],
    });

    // ── 7. Flatten + apply chronological day ordering ─────────────────────
    // Prisma pre-sorts by (startTime, sectionLabel) within each day.
    // The JS sort applies the primary chronological day ordering.
    const entries = rawEntries
      .map((e) => ({
        entryId:    e.entryId,
        sessionId:  e.sessionId,
        entryType:  e.entryType,
        isOverride: e.isOverride,

        sectionId:              e.section.sectionId,
        sectionLabel:           e.section.sectionLabel,
        semesterNumber:         e.section.semesterNumber,
        shift:                  e.section.shift,
        programCode:            e.section.curriculum.program.code,
        programName:            e.section.curriculum.program.name,
        curriculumVersionLabel: e.section.curriculum.versionLabel,

        courseId:   e.course.courseId,
        courseCode: e.course.code,
        courseName: e.course.name,
        courseType: e.course.courseType,

        facultyId:           e.faculty.facultyId,
        facultyFullName:     e.faculty.fullName,
        facultyEmployeeCode: e.faculty.employeeCode,

        roomId:       e.room.roomId,
        roomNumber:   e.room.roomNumber,
        roomType:     e.room.roomType,
        buildingCode: e.room.building.code,
        buildingName: e.room.building.name,

        slotId:       e.slot.slotId,
        dayOfWeek:    e.slot.dayOfWeek,
        startTime:    fromTimeDate(e.slot.startTime),
        endTime:      addMinutesToTime(fromTimeDate(e.slot.startTime), resolveSessionDurationMins(e.durationMins, e.slot.durationMins)),
        durationMins: resolveSessionDurationMins(e.durationMins, e.slot.durationMins),
      }))
      .sort((a, b) => {
        const dayDiff = (DAY_ORDER[a.dayOfWeek] ?? 9) - (DAY_ORDER[b.dayOfWeek] ?? 9);
        if (dayDiff !== 0) return dayDiff;
        const timeDiff = a.startTime.localeCompare(b.startTime);
        if (timeDiff !== 0) return timeDiff;
        return a.sectionLabel.localeCompare(b.sectionLabel);
      });

    return NextResponse.json({
      success: true,
      data: {
        term:    { termId: published.term.termId, label: published.term.label },
        entries,
        count:   entries.length,
      },
    });

  } catch (error) {
    console.error('GET /api/timetable/[termId]/by-faculty/[facultyId] error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to fetch faculty timetable' },
      { status: 500 },
    );
  }
}