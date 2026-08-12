/**
 * src/app/api/timetable/[termId]/by-section/[sectionId]/route.ts
 *
 * GET /api/timetable/[termId]/by-section/[sectionId]
 *
 * Returns all published timetable entries for a specific section in a given
 * academic term. The term must have a published timetable.
 *
 * Authorization: covered by the existing '/api/timetable' middleware entry.
 * No per-role restriction beyond middleware authentication.
 *
 * Uses index ix_te_section (sessionId, sectionId, slotId).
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
  { params }: { params: Promise<{ termId: string; sectionId: string }> },
): Promise<NextResponse> {
  try {
    const { termId: rawTermId, sectionId: rawSectionId } = await params;
    // ── 1. Validate termId ─────────────────────────────────────────────────
    const termParsed = consumerTimetableParamSchema.safeParse({ termId: rawTermId });
    if (!termParsed.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(termParsed.error) },
        { status: 400 },
      );
    }
    const termId = termParsed.data.termId;

    // ── 2. Validate sectionId ─────────────────────────────────────────────
    const sectionId = parseInt(rawSectionId, 10);
    if (isNaN(sectionId) || sectionId <= 0) {
      return NextResponse.json(
        { success: false, message: 'sectionId must be a positive integer' },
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

    // ── 4. Verify the section exists ───────────────────────────────────────
    const sectionExists = await prisma.section.findUnique({
      where:  { sectionId },
      select: { sectionId: true },
    });

    if (!sectionExists) {
      return NextResponse.json(
        { success: false, message: `Section #${sectionId} not found` },
        { status: 404 },
      );
    }

    // ── 5. Fetch entries — ix_te_section (sessionId, sectionId, slotId) ───
    const rawEntries = await prisma.timetableEntry.findMany({
      where: {
        sessionId: published.sessionId,
        sectionId,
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
    console.error('GET /api/timetable/[termId]/by-section/[sectionId] error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to fetch section timetable' },
      { status: 500 },
    );
  }
}