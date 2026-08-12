/**
 * src/app/api/export/timetable/[termId]/[format]/route.ts
 *
 * GET /api/export/timetable/[termId]/[format]
 *
 * Exports the published timetable for an academic term as a downloadable file.
 * Supported formats: csv | excel | pdf
 *
 * Authorization: ADMIN and FACULTY (registered in middleware routeAccess).
 *
 * FACULTY self-restriction: a faculty member may only export their own schedule.
 * The route resolves x-user-id → facultyId and filters entries before serialisation.
 * For CSV and PDF: only the caller's entries are included.
 * For Excel: FACULTY receives a single-faculty sheet; ADMIN receives the full
 * four-sheet workbook (All Entries, By Section, By Faculty, By Room).
 *
 * Data source: identical Prisma select and flat mapper to the by-faculty/
 * by-section/by-room/by-department JSON endpoints, minus violations[].
 * Constraint violations are excluded — this is a consumer-facing export.
 */

import { NextRequest, NextResponse } from 'next/server';
import { prisma }                    from '@/lib/prisma';
import { consumerTimetableParamSchema,
         formatZodErrors }           from '@/lib/validation';
import { fromTimeDate, addMinutesToTime, resolveSessionDurationMins } from '@/lib/scheduler/utils';
import { buildCsv, buildExcel, buildPdf,
         toFileSlug, FlatEntry,
         DAY_ORDER }                 from '@/lib/exportSerializers';

const VALID_FORMATS = ['csv', 'excel', 'pdf'] as const;
type ExportFormat = typeof VALID_FORMATS[number];

// ── GET handler ───────────────────────────────────────────────────────────────

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ termId: string; format: string }> },
): Promise<NextResponse> {
  try {
    const { termId: rawTermId, format: rawFormat } = await params;
    // ── 1. Validate termId ─────────────────────────────────────────────────
    const termParsed = consumerTimetableParamSchema.safeParse({ termId: rawTermId });
    if (!termParsed.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(termParsed.error) },
        { status: 400 },
      );
    }
    const termId = termParsed.data.termId;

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

    // ── 3. FACULTY self-restriction ────────────────────────────────────────
    // x-user-role is uppercase ('FACULTY') — injected by middleware from the JWT.
    const role = request.headers.get('x-user-role') ?? '';

    let callerFacultyId: number | null = null;

    if (role === 'FACULTY') {
      const rawUserId = request.headers.get('x-user-id');
      const userId    = rawUserId ? parseInt(rawUserId, 10) : NaN;
      if (!rawUserId || isNaN(userId)) {
        return NextResponse.json(
          { success: false, message: 'Authentication required' },
          { status: 401 },
        );
      }

      const callerFaculty = await prisma.faculty.findUnique({
        where:  { userId },
        select: { facultyId: true },
      });

      if (!callerFaculty) {
        return NextResponse.json(
          { success: false, message: 'Access denied. No faculty record for this user.' },
          { status: 403 },
        );
      }

      callerFacultyId = callerFaculty.facultyId;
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

    // ── 5. Fetch all entries for the published session ─────────────────────
    // Same select as the consumer timetable JSON routes — violations[] excluded.
    const rawEntries = await prisma.timetableEntry.findMany({
      where: { sessionId: published.sessionId },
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
            slotId:       true,
            dayOfWeek:    true,
            startTime:    true,
            endTime:      true,
            durationMins: true,
          },
        },
        // constraintViolations intentionally omitted — consumer export only
      },
      orderBy: [
        { slot: { startTime: 'asc' } },
        { section: { sectionLabel: 'asc' } },
      ],
    });

    // ── 6. Flatten entries ─────────────────────────────────────────────────
    let entries: FlatEntry[] = rawEntries.map((e) => ({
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

      // violations omitted — consumer view
    }));

    // ── 7. Apply chronological day ordering ───────────────────────────────
    entries.sort((a, b) => {
      const dayDiff = (DAY_ORDER[a.dayOfWeek] ?? 9) - (DAY_ORDER[b.dayOfWeek] ?? 9);
      if (dayDiff !== 0) return dayDiff;
      const timeDiff = a.startTime.localeCompare(b.startTime);
      if (timeDiff !== 0) return timeDiff;
      return a.sectionLabel.localeCompare(b.sectionLabel);
    });

    // ── 8. Apply FACULTY filter (after sort, before serialisation) ─────────
    // FACULTY callers receive only their own entries.
    // ADMIN callers receive all entries.
    if (callerFacultyId !== null) {
      entries = entries.filter((e) => e.facultyId === callerFacultyId);
    }

    // ── 9. Serialise and respond ──────────────────────────────────────────
    const slug     = toFileSlug(published.term.label);
    const basename = `timetable-${slug}`;

    if (format === 'csv') {
      const csv = buildCsv(entries, /* includeViolations */ false);
      return new NextResponse(csv, {
        status:  200,
        headers: {
          'Content-Type':        'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="${basename}.csv"`,
        },
      });
    }

    if (format === 'excel') {
      // FACULTY: single sheet containing only their entries, sorted by day → time.
      // ADMIN: four-sheet workbook covering all entries by each dimension.
      let sheets;
      if (callerFacultyId !== null) {
        sheets = [{ name: 'My Schedule', entries }];
      } else {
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
        sheets = [
          { name: 'All Entries', entries },
          { name: 'By Section',  entries: bySection },
          { name: 'By Faculty',  entries: byFaculty },
          { name: 'By Room',     entries: byRoom },
        ];
      }

      const buffer = await buildExcel(sheets);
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
    const title    = `Published Timetable — ${published.term.label}`;
    const subtitle = callerFacultyId !== null
      ? entries[0]?.facultyFullName ?? 'Faculty Schedule'
      : 'Full Timetable';
    const buffer   = await buildPdf(entries, title, subtitle, /* includeFacultyColumn */ callerFacultyId === null);

    return new NextResponse(new Uint8Array(buffer), {
      status:  200,
      headers: {
        'Content-Type':        'application/pdf',
        'Content-Disposition': `attachment; filename="${basename}.pdf"`,
        'Content-Length':      buffer.byteLength.toString(),
      },
    });

  } catch (error) {
    console.error('GET /api/export/timetable/[termId]/[format] error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to generate export' },
      { status: 500 },
    );
  }
}