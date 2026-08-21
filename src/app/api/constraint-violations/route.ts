/**
 * src/app/api/constraint-violations/route.ts
 *
 * GET /api/constraint-violations?sessionId=X
 *
 * Returns all constraint violations recorded for a scheduling session,
 * together with an inline summary (total and per-type counts) and the
 * session identity header. All data needed by the diagnostics UI is
 * returned in a single round-trip.
 *
 * ── Design constraints ────────────────────────────────────────────────────────
 * • READ-ONLY. The scheduler (writer.ts) is the sole writer of ConstraintViolation.
 * • NO filter query params. All violations for the session are returned. The
 *   diagnostics UI applies client-side filtering, consistent with the timetable entries endpoint.
 * • The flat violation response shape is a VERSIONED CONTRACT. Fields may be
 *   added additively in future phases but must NEVER be renamed or removed.
 *   Export consumers depend on these field names as column headers.
 * • entryId is nullable (Int?) in the schema. Violations produced for genes that
 *   could not be written due to a DB uniqueness conflict have entryId = null.
 *   Entry-context fields are still populated in that case, resolved from
 *   ConstraintViolation.geneSnapshot (an ID-only snapshot of the gene's
 *   intended placement, captured by checkDoubleBookings() at violation-
 *   detection time — see the "Resolve entry details from geneSnapshot"
 *   section below). Fields are only left null if geneSnapshot itself is also
 *   absent, or one of its referenced IDs fails to resolve.
 * • slot.startTime and slot.endTime are @db.Time(0) fields. Prisma returns them
 *   as JavaScript Date objects; fromTimeDate() converts them to "HH:MM" strings.
 *   The conversion is only applied when entry is non-null.
 * • The summary.byType array is sorted: hard violations first (alphabetically),
 *   then soft violations (alphabetically). This ordering is explicit — not
 *   incidental — so that future constraint names of any case continue to sort
 *   correctly.
 *
 * ── Dual-source design (completed vs published sessions) ─────────────────────
 * After a session is published, its live ConstraintViolation rows are deleted
 * (moved to ConstraintViolationArchive by the publish transaction). To preserve
 * full diagnostic access after publication:
 *
 *   completed  → reads from ConstraintViolation  (has Prisma FK join to TimetableEntry)
 *   published  → reads from ConstraintViolationArchive + separate TimetableEntry
 *                enrichment via entryId lookup (archive has no FK relation declared)
 *
 * Both paths produce an IDENTICAL response shape. The UI cannot distinguish
 * whether data came from the live table or the archive.
 *
 * ── Indexes utilised ─────────────────────────────────────────────────────────
 * ix_cv_session (sessionId): covers the primary WHERE filter for findMany.
 * ix_cv_severity (sessionId, severity): available for future server-side
 *   severity filtering if needed.
 *
 * ── Response envelope ────────────────────────────────────────────────────────
 * Consistent with all prior phases:
 *   GET success: { success: true, data: { session, summary, violations, count } }
 *   Error:       { success: false, message: string }
 *
 * ── Authorization ────────────────────────────────────────────────────────────
 * ADMIN only (registered in src/middleware.ts routeAccess).
 */

import { NextRequest, NextResponse } from 'next/server';
import { prisma }                    from '@/lib/prisma';
import { timetableSessionParamSchema, formatZodErrors } from '@/lib/validation';
import { ViolationSeverity }              from '@prisma/client';
import { fromTimeDate, addMinutesToDate, resolveSessionDurationMins } from '@/lib/scheduler/utils';

// ── Shared normalised violation shape ────────────────────────────────────────
// Both the live-table path (completed sessions) and the archive path (published
// sessions) normalise their raw data into this shape before the common flat
// mapper runs. This eliminates duplicated mapping logic.

interface NormalisedViolation {
  violationId:   number;
  sessionId:     number;
  severity:      ViolationSeverity;
  violationType: string;
  description:   string | null;
  entryId:       number | null;
  // ID-only snapshot captured at violation-detection time (see
  // checkDoubleBookings in constraints.ts). Used below to resolve full
  // placement details when entry is null — i.e. when the gene's
  // TimetableEntry write was skipped by a DB unique constraint.
  geneSnapshot: {
    sectionId: number;
    courseId:  number;
    facultyId: number;
    roomId:    number;
    slotId:    number;
    entryType: string;
    // Added alongside the same field on the shared geneSnapshot type in
    // scheduler/types.ts and constraints.ts's snapshotFor(). Optional,
    // matching the shared type exactly — older snapshots captured before
    // this field existed simply lack it, correctly falling back to
    // slot.durationMins via resolveSessionDurationMins below.
    durationMins?: number;
  } | null;
  // Nullable entry context — populated from TimetableEntry for both paths.
  // null when entryId is null (P2002-skipped gene).
  entry: {
    entryType:    string;
    sectionId:    number;
    sectionLabel: string;
    semesterNumber: number;
    courseCode:   string;
    courseName:   string;
    facultyFullName:     string;
    facultyEmployeeCode: string;
    roomNumber:   string;
    buildingCode: string;
    dayOfWeek:    string;
    startTime:    Date;
    endTime:      Date;
  } | null;
}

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

    // ── Load session ─────────────────────────────────────────────────────────
    const session = await prisma.schedulingSession.findUnique({
      where:  { sessionId },
      select: {
        sessionId:      true,
        status:         true,
        hardViolations: true,
        softViolations: true,
        term: { select: { termId: true, label: true } },
      },
    });

    if (!session) {
      return NextResponse.json(
        { success: false, message: `Scheduling session #${sessionId} not found` },
        { status: 404 },
      );
    }

    // ── Load violations — source depends on session status ───────────────────
    // completed  → live ConstraintViolation table (Prisma FK join to TimetableEntry)
    // published  → ConstraintViolationArchive + separate TimetableEntry enrichment
    //              (the archive has no FK relation to TimetableEntry by design)
    // Both paths produce NormalisedViolation[] — the same shape fed into the
    // shared flat mapper below. The UI cannot distinguish the data source.
    let normalisedViolations: NormalisedViolation[];

    if (session.status !== 'published') {
      // ── Completed (and any other non-published) status: live table ─────────
      const liveRows = await prisma.constraintViolation.findMany({
        where: { sessionId },
        select: {
          violationId:   true,
          sessionId:     true,
          severity:      true,
          violationType: true,
          description:   true,
          entryId:       true,
          geneSnapshot:  true,
          entry: {
            select: {
              entryType:    true,
              durationMins: true, // entry's own snapshotted duration — null for pre-atomic-migration entries
              section: {
                select: {
                  sectionId:      true,
                  sectionLabel:   true,
                  semesterNumber: true,
                },
              },
              course:  { select: { code: true, name: true } },
              faculty: { select: { fullName: true, employeeCode: true } },
              room: {
                select: {
                  roomNumber: true,
                  building: { select: { code: true } },
                },
              },
              slot: {
                select: {
                  dayOfWeek:    true,
                  startTime:    true,
                  endTime:      true,
                  durationMins: true,
                },
              },
            },
          },
        },
        orderBy: [
          { severity:      'asc' },
          { violationType: 'asc' },
          { violationId:   'asc' },
        ],
      });

      normalisedViolations = liveRows.map((v) => ({
        violationId:   v.violationId,
        sessionId:     v.sessionId,
        severity:      v.severity,
        violationType: v.violationType,
        description:   v.description,
        entryId:       v.entryId,
        geneSnapshot:  v.geneSnapshot as NormalisedViolation['geneSnapshot'],
        entry:         v.entry
          ? {
              entryType:           v.entry.entryType,
              sectionId:           v.entry.section.sectionId,
              sectionLabel:        v.entry.section.sectionLabel,
              semesterNumber:      v.entry.section.semesterNumber,
              courseCode:          v.entry.course.code,
              courseName:          v.entry.course.name,
              facultyFullName:     v.entry.faculty.fullName,
              facultyEmployeeCode: v.entry.faculty.employeeCode,
              roomNumber:          v.entry.room.roomNumber,
              buildingCode:        v.entry.room.building.code,
              dayOfWeek:           v.entry.slot.dayOfWeek,
              startTime:           v.entry.slot.startTime,
              endTime:             addMinutesToDate(v.entry.slot.startTime, resolveSessionDurationMins(v.entry.durationMins, v.entry.slot.durationMins)),
            }
          : null,
      }));

    } else {
      // ── Published status: archive table + manual TimetableEntry enrichment ─
      // The archive has no FK relations. We fetch archive rows, collect the
      // non-null entryIds, load the matching TimetableEntry rows in one query,
      // then enrich each archive row in the application layer.
      const archiveRows = await prisma.constraintViolationArchive.findMany({
        where: { sessionId },
        select: {
          violationId:   true,
          sessionId:     true,
          severity:      true,
          violationType: true,
          description:   true,
          entryId:       true,
          geneSnapshot:  true,
        },
        orderBy: [
          { severity:      'asc' },
          { violationType: 'asc' },
          { violationId:   'asc' },
        ],
      });

      // Collect non-null entryIds for the batch TimetableEntry lookup.
      const entryIds = [...new Set(
        archiveRows.map((r) => r.entryId).filter((id): id is number => id !== null)
      )];

      // Fetch all relevant TimetableEntry rows in one query.
      // TimetableEntry is never deleted — rows are always present after publication.
      const entryRows = entryIds.length > 0
        ? await prisma.timetableEntry.findMany({
            where:  { entryId: { in: entryIds } },
            select: {
              entryId:      true,
              entryType:    true,
              durationMins: true, // entry's own snapshotted duration — null for pre-atomic-migration entries
              section: {
                select: {
                  sectionId:      true,
                  sectionLabel:   true,
                  semesterNumber: true,
                },
              },
              course:  { select: { code: true, name: true } },
              faculty: { select: { fullName: true, employeeCode: true } },
              room: {
                select: {
                  roomNumber: true,
                  building: { select: { code: true } },
                },
              },
              slot: {
                select: {
                  dayOfWeek:    true,
                  startTime:    true,
                  endTime:      true,
                  durationMins: true,
                },
              },
            },
          })
        : [];

      // Build O(1) lookup map: entryId → enriched entry data.
      const entryMap = new Map(entryRows.map((e) => [e.entryId, e]));

      normalisedViolations = archiveRows.map((v) => {
        const entry = v.entryId !== null ? (entryMap.get(v.entryId) ?? null) : null;
        return {
          violationId:   v.violationId,
          sessionId:     v.sessionId,
          severity:      v.severity,
          violationType: v.violationType,
          description:   v.description,
          entryId:       v.entryId,
          geneSnapshot:  v.geneSnapshot as NormalisedViolation['geneSnapshot'],
          entry:         entry
            ? {
                entryType:           entry.entryType,
                sectionId:           entry.section.sectionId,
                sectionLabel:        entry.section.sectionLabel,
                semesterNumber:      entry.section.semesterNumber,
                courseCode:          entry.course.code,
                courseName:          entry.course.name,
                facultyFullName:     entry.faculty.fullName,
                facultyEmployeeCode: entry.faculty.employeeCode,
                roomNumber:          entry.room.roomNumber,
                buildingCode:        entry.room.building.code,
                dayOfWeek:           entry.slot.dayOfWeek,
                startTime:           entry.slot.startTime,
                endTime:             addMinutesToDate(entry.slot.startTime, resolveSessionDurationMins(entry.durationMins, entry.slot.durationMins)),
              }
            : null,
        };
      });
    }

    // ── Resolve entry details from geneSnapshot where entry is null ──────────
    // Applies identically to both paths above, since both produce the same
    // NormalisedViolation[] shape by this point. A violation with entry=null
    // and a geneSnapshot represents a gene whose TimetableEntry write was
    // skipped by a DB unique constraint (e.g. two genes sharing the same
    // faculty+slot) — the snapshot still describes what was actually
    // proposed, so it's resolved here into the exact same entry shape the
    // real join produces, letting the common flat mapper below treat both
    // sources identically with no further changes.
    const needsResolution = normalisedViolations.filter((v) => !v.entry && v.geneSnapshot);

    if (needsResolution.length > 0) {
      const sectionIds = [...new Set(needsResolution.map((v) => v.geneSnapshot!.sectionId))];
      const courseIds  = [...new Set(needsResolution.map((v) => v.geneSnapshot!.courseId))];
      const facultyIds = [...new Set(needsResolution.map((v) => v.geneSnapshot!.facultyId))];
      const roomIds    = [...new Set(needsResolution.map((v) => v.geneSnapshot!.roomId))];
      const slotIds    = [...new Set(needsResolution.map((v) => v.geneSnapshot!.slotId))];

      const [sections, courses, facultyRows, rooms, slots] = await Promise.all([
        prisma.section.findMany({
          where:  { sectionId: { in: sectionIds } },
          select: { sectionId: true, sectionLabel: true, semesterNumber: true },
        }),
        prisma.course.findMany({
          where:  { courseId: { in: courseIds } },
          select: { courseId: true, code: true, name: true },
        }),
        prisma.faculty.findMany({
          where:  { facultyId: { in: facultyIds } },
          select: { facultyId: true, fullName: true, employeeCode: true },
        }),
        prisma.room.findMany({
          where:  { roomId: { in: roomIds } },
          select: { roomId: true, roomNumber: true, building: { select: { code: true } } },
        }),
        prisma.timeSlot.findMany({
          where:  { slotId: { in: slotIds } },
          select: { slotId: true, dayOfWeek: true, startTime: true, endTime: true, durationMins: true },
        }),
      ]);

      const sectionById = new Map(sections.map((s) => [s.sectionId, s]));
      const courseById  = new Map(courses.map((c) => [c.courseId, c]));
      const facultyById = new Map(facultyRows.map((f) => [f.facultyId, f]));
      const roomById    = new Map(rooms.map((r) => [r.roomId, r]));
      const slotById    = new Map(slots.map((s) => [s.slotId, s]));

      for (const v of normalisedViolations) {
        if (v.entry || !v.geneSnapshot) continue;

        const section = sectionById.get(v.geneSnapshot.sectionId);
        const course  = courseById.get(v.geneSnapshot.courseId);
        const faculty = facultyById.get(v.geneSnapshot.facultyId);
        const room    = roomById.get(v.geneSnapshot.roomId);
        const slot    = slotById.get(v.geneSnapshot.slotId);

        // Only build entry if every referenced ID actually resolved — a
        // partial/best-effort reconstruction with some fields missing would
        // be misleading. In the normal case (nothing deleted mid-session)
        // all five always resolve.
        if (!section || !course || !faculty || !room || !slot) continue;

        v.entry = {
          entryType:           v.geneSnapshot.entryType,
          sectionId:           section.sectionId,
          sectionLabel:        section.sectionLabel,
          semesterNumber:      section.semesterNumber,
          courseCode:          course.code,
          courseName:          course.name,
          facultyFullName:     faculty.fullName,
          facultyEmployeeCode: faculty.employeeCode,
          roomNumber:          room.roomNumber,
          buildingCode:        room.building.code,
          dayOfWeek:           slot.dayOfWeek,
          startTime:           slot.startTime,
          // Gap closed: geneSnapshot.durationMins now carries the true
          // session duration for violations detected after this fix
          // shipped. Legacy snapshots (captured before geneSnapshot had
          // this field) fall back to slot.durationMins — correct for them,
          // since they can only originate from before the atomic-slot
          // migration, when a whole TimeSlot row genuinely was the session.
          endTime:             addMinutesToDate(slot.startTime, resolveSessionDurationMins(v.geneSnapshot.durationMins, slot.durationMins)),
        };
      }
    }

    // ── Common flat mapper ───────────────────────────────────────────────────
    // Receives NormalisedViolation[] regardless of source.
    // Produces the versioned response contract shape.
    // fromTimeDate converts @db.Time(0) Date objects to "HH:MM" strings.
    const violations = normalisedViolations.map((v) => ({
      // ── Violation identity ────────────────────────────────────────────────
      violationId:         v.violationId,
      sessionId:           v.sessionId,
      severity:            v.severity,
      violationType:       v.violationType,
      description:         v.description,
      entryId:             v.entryId,

      // ── Entry context — all null when entryId is null ─────────────────────
      entryType:           v.entry?.entryType          ?? null,
      sectionId:           v.entry?.sectionId          ?? null,
      sectionLabel:        v.entry?.sectionLabel        ?? null,
      semesterNumber:      v.entry?.semesterNumber      ?? null,
      courseCode:          v.entry?.courseCode          ?? null,
      courseName:          v.entry?.courseName          ?? null,
      facultyFullName:     v.entry?.facultyFullName     ?? null,
      facultyEmployeeCode: v.entry?.facultyEmployeeCode ?? null,
      roomNumber:          v.entry?.roomNumber          ?? null,
      buildingCode:        v.entry?.buildingCode        ?? null,
      dayOfWeek:           v.entry?.dayOfWeek           ?? null,
      // fromTimeDate is only called when entry is non-null.
      startTime:           v.entry ? fromTimeDate(v.entry.startTime) : null,
      endTime:             v.entry ? fromTimeDate(v.entry.endTime)   : null,
    }));

    // ── Build inline summary ─────────────────────────────────────────────────
    // Counts are derived from the violation list in the application layer —
    // no separate groupBy query is needed. At the expected violation count
    // (typically < 200, maximum ~11,000 in a degenerate case), this is O(n)
    // and executes in under 1ms.
    //
    // violationType is always exclusively hard OR exclusively soft (the hard and
    // soft constraint name sets are disjoint by design in the scheduler). The
    // severity value stored in the map therefore correctly represents all
    // violations of that type.

    type ByTypeEntry = { severity: ViolationSeverity; count: number };
    const byTypeMap = new Map<string, ByTypeEntry>();

    let hardCount = 0;
    let softCount = 0;

    for (const v of normalisedViolations) {
      switch (v.severity) {
        case ViolationSeverity.hard:
          hardCount++;
          break;

        case ViolationSeverity.soft:
          softCount++;
          break;

        default:
          break;
      }

      const existing = byTypeMap.get(v.violationType);
      if (existing) {
        existing.count++;
      } else {
        byTypeMap.set(v.violationType, { severity: v.severity, count: 1 });
      }
    }

    // Sort byType: hard violations first (alphabetically within hard),
    // then soft violations (alphabetically within soft).
    // This ordering is explicit — not incidental — so future constraint names
    // of any case (uppercase or lowercase) continue to sort correctly.
    const byType = [...byTypeMap.entries()]
      .map(([violationType, { severity, count }]) => ({ violationType, severity, count }))
      .sort((a, b) => {
        if (a.severity !== b.severity) return a.severity === ViolationSeverity.hard ? -1 : 1;
        return a.violationType.localeCompare(b.violationType);
      });

    return NextResponse.json({
      success: true,
      data: {
        session: {
          sessionId:      session.sessionId,
          status:         session.status,
          hardViolations: session.hardViolations,
          softViolations: session.softViolations,
          term: {
            termId: session.term.termId,
            label:  session.term.label,
          },
        },
        summary: {
          total:  normalisedViolations.length,
          hard:   hardCount,
          soft:   softCount,
          byType,
        },
        violations,
        count: violations.length,
      },
    });

  } catch (error) {
    console.error('GET /api/constraint-violations error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to fetch constraint violations' },
      { status: 500 },
    );
  }
}