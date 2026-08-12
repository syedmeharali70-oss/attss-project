/**
 * src/app/api/timetable/[termId]/by-department/[departmentId]/route.ts
 *
 * GET /api/timetable/[termId]/by-department/[departmentId]
 *
 * Returns all published timetable entries for courses owned by a specific
 * department in a given academic term. The term must have a published timetable.
 *
 * "By department" means: all TimetableEntry rows where the scheduled course
 * belongs to the department (Course.departmentId = departmentId). This is the
 * natural interpretation — courses are owned by departments regardless of which
 * section or programme they appear in.
 *
 * Authorization: covered by the existing '/api/timetable' middleware entry.
 * No per-role restriction beyond middleware authentication.
 *
 * Index: Prisma generates a filtered join on Course.departmentId covered by
 * ix_course_dept (departmentId). The primary filter on sessionId uses ix_te_session.
 * Entry shape matches the published timetable flat contract, minus violations[].
 */

import { NextRequest, NextResponse } from 'next/server';
import { prisma }                    from '@/lib/prisma';
import { consumerTimetableParamSchema,
         formatZodErrors }           from '@/lib/validation';
import { fromTimeDate, addMinutesToTime, resolveSessionDurationMins } from '@/lib/scheduler/utils';

// ── Day ordering ─────────────────────────────────────────────────────────────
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
  _request: NextRequest,
  { params }: { params: Promise<{ termId: string; departmentId: string }> },
): Promise<NextResponse> {
  try {
    const { termId: rawTermId, departmentId: rawDepartmentId } = await params;
    // ── 1. Validate termId ─────────────────────────────────────────────────
    const termParsed = consumerTimetableParamSchema.safeParse({ termId: rawTermId });
    if (!termParsed.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(termParsed.error) },
        { status: 400 },
      );
    }
    const termId = termParsed.data.termId;

    // ── 2. Validate departmentId ──────────────────────────────────────────
    const departmentId = parseInt(rawDepartmentId, 10);
    if (isNaN(departmentId) || departmentId <= 0) {
      return NextResponse.json(
        { success: false, message: 'departmentId must be a positive integer' },
        { status: 400 },
      );
    }

    // ── 3. Resolve termId → published session ─────────────────────────────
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

    // ── 4. Verify the department exists ───────────────────────────────────
    const departmentExists = await prisma.department.findUnique({
      where:  { departmentId },
      select: { departmentId: true },
    });

    if (!departmentExists) {
      return NextResponse.json(
        { success: false, message: `Department #${departmentId} not found` },
        { status: 404 },
      );
    }

    // ── 5. Fetch entries — filtered via course.departmentId ────────────────
    const rawEntries = await prisma.timetableEntry.findMany({
      where: {
        sessionId: published.sessionId,
        course:    { departmentId },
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

    // ── 6. Flatten + apply chronological day ordering ─────────────────────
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
    console.error('GET /api/timetable/[termId]/by-department/[departmentId] error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to fetch department timetable' },
      { status: 500 },
    );
  }
}