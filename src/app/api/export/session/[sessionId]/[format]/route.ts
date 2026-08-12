/**
 * src/app/api/export/session/[sessionId]/[format]/route.ts
 *
 * GET /api/export/session/[sessionId]/[format]
 *
 * Exports a scheduling session's timetable entries as a downloadable file.
 * Supported formats: csv | excel | pdf
 *
 * Data source: identical Prisma query and flat mapper to the timetable entries
 * JSON endpoint. Constraint violations are included in CSV (admin view); omitted
 * from Excel and PDF for readability.
 *
 * Authorization: ADMIN only (registered in middleware routeAccess).
 */

import { NextRequest, NextResponse } from 'next/server';
import { prisma }                    from '@/lib/prisma';
import { timetableSessionParamSchema,
         formatZodErrors }           from '@/lib/validation';
import { fromTimeDate, addMinutesToTime, resolveSessionDurationMins } from '@/lib/scheduler/utils';
import { buildCsv, buildExcel, buildPdf,
         toFileSlug, FlatEntry,
         DAY_ORDER }               from '@/lib/exportSerializers';

const VALID_FORMATS = ['csv', 'excel', 'pdf'] as const;
type ExportFormat = typeof VALID_FORMATS[number];

// ── GET handler ───────────────────────────────────────────────────────────────

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ sessionId: string; format: string }> },
): Promise<NextResponse> {
  try {
    const { sessionId: rawSessionId, format: rawFormat } = await params;
    // ── 1. Validate sessionId ──────────────────────────────────────────────
    const parsed = timetableSessionParamSchema.safeParse({ sessionId: rawSessionId });
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(parsed.error) },
        { status: 400 },
      );
    }
    const { sessionId } = parsed.data;

    // ── 2. Validate format ─────────────────────────────────────────────────
    if (!(VALID_FORMATS as readonly string[]).includes(rawFormat)) {
      return NextResponse.json(
        {
          success: false,
          message: `Unsupported format '${rawFormat}'. Valid formats: ${VALID_FORMATS.join(', ')}.`,
        },
        { status: 400 },
      );
    }
    const format = rawFormat as ExportFormat;

    // ── 3. Fetch entries and session in parallel ───────────────────────────
    // Identical select and flat mapper to the timetable entries endpoint — the versioned contract.
    const [rawEntries, session] = await Promise.all([
      prisma.timetableEntry.findMany({
        where: { sessionId },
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
          constraintViolations: {
            select: {
              violationId:   true,
              severity:      true,
              violationType: true,
              description:   true,
            },
          },
        },
        orderBy: [
          { slot: { startTime: 'asc' } },
          { section: { sectionLabel: 'asc' } },
        ],
      }),

      prisma.schedulingSession.findUnique({
        where:  { sessionId },
        select: {
          sessionId: true,
          status:    true,
          term:      { select: { label: true } },
        },
      }),
    ]);

    // ── 4. Session not found ───────────────────────────────────────────────
    if (!session) {
      return NextResponse.json(
        { success: false, message: `Scheduling session #${sessionId} not found` },
        { status: 404 },
      );
    }

    // ── 5. Flatten entries ─────────────────────────────────────────────────
    const entries: FlatEntry[] = rawEntries.map((e) => ({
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

      violations: e.constraintViolations.map((v) => ({
        violationId:   v.violationId,
        severity:      v.severity,
        violationType: v.violationType,
        description:   v.description,
      })),
    }));

    // ── 6. Apply chronological day ordering ───────────────────────────────
    entries.sort((a, b) => {
      const dayDiff = (DAY_ORDER[a.dayOfWeek] ?? 9) - (DAY_ORDER[b.dayOfWeek] ?? 9);
      if (dayDiff !== 0) return dayDiff;
      const timeDiff = a.startTime.localeCompare(b.startTime);
      if (timeDiff !== 0) return timeDiff;
      return a.sectionLabel.localeCompare(b.sectionLabel);
    });

    // ── 7. Serialize and respond ──────────────────────────────────────────
    const slug     = toFileSlug(session.term.label);
    const basename = `timetable-session-${sessionId}-${slug}`;

    if (format === 'csv') {
      const csv = buildCsv(entries, /* includeViolations */ true);
      return new NextResponse(csv, {
        status:  200,
        headers: {
          'Content-Type':        'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="${basename}.csv"`,
        },
      });
    }

    if (format === 'excel') {
      // Each sheet receives a shallow copy sorted by its primary dimension,
      // then by day (Monday→Saturday via DAY_ORDER), then by start time.
      // Shallow copies share the same entry objects — no data duplication.
      const bySection = [...entries].sort((a, b) => {
        const dim = a.sectionLabel.localeCompare(b.sectionLabel);
        if (dim !== 0) return dim;
        const day = (DAY_ORDER[a.dayOfWeek] ?? 9) - (DAY_ORDER[b.dayOfWeek] ?? 9);
        if (day !== 0) return day;
        const time = a.startTime.localeCompare(b.startTime);
        if (time !== 0) return time;
        return a.courseCode.localeCompare(b.courseCode);
      });
      const byFaculty = [...entries].sort((a, b) => {
        const dim = a.facultyFullName.localeCompare(b.facultyFullName);
        if (dim !== 0) return dim;
        const day = (DAY_ORDER[a.dayOfWeek] ?? 9) - (DAY_ORDER[b.dayOfWeek] ?? 9);
        if (day !== 0) return day;
        const time = a.startTime.localeCompare(b.startTime);
        if (time !== 0) return time;
        return a.sectionLabel.localeCompare(b.sectionLabel);
      });
      const byRoom = [...entries].sort((a, b) => {
        const dim = a.roomNumber.localeCompare(b.roomNumber);
        if (dim !== 0) return dim;
        const day = (DAY_ORDER[a.dayOfWeek] ?? 9) - (DAY_ORDER[b.dayOfWeek] ?? 9);
        if (day !== 0) return day;
        const time = a.startTime.localeCompare(b.startTime);
        if (time !== 0) return time;
        return a.sectionLabel.localeCompare(b.sectionLabel);
      });

      const buffer = await buildExcel([
        { name: 'All Entries', entries },
        { name: 'By Section',  entries: bySection },
        { name: 'By Faculty',  entries: byFaculty },
        { name: 'By Room',     entries: byRoom },
      ]);

      return new NextResponse(new Uint8Array(buffer), {
        status:  200,
        headers: {
          'Content-Type':        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="${basename}.xlsx"`,
          'Content-Length':      buffer.byteLength.toString(),
        },
      });
    }

    // format === 'pdf'
    const title    = `Timetable — Session #${sessionId}`;
    const subtitle = `${session.term.label} · ${session.status}`;
    const buffer   = await buildPdf(entries, title, subtitle, /* includeFacultyColumn */ true);

    return new NextResponse(new Uint8Array(buffer), {
      status:  200,
      headers: {
        'Content-Type':        'application/pdf',
        'Content-Disposition': `attachment; filename="${basename}.pdf"`,
        'Content-Length':      buffer.byteLength.toString(),
      },
    });

  } catch (error) {
    console.error('GET /api/export/session/[sessionId]/[format] error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to generate export' },
      { status: 500 },
    );
  }
}