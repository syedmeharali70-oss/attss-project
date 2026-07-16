/**
 * src/app/api/timetable-entries/swap/route.ts
 *
 * POST /api/timetable-entries/swap
 *
 * Atomically exchanges one field (faculty, room, or slot) between two
 * timetable entries in the same session.
 *
 * Authorization: ADMIN only. Covered by the existing
 * '/api/timetable-entries': ['ADMIN'] middleware prefix — no new entry required.
 *
 * Pre-validation checks only the constraints relevant to the swapped field,
 * excluding both entries from each check so that the values being freed by
 * the swap do not falsely trigger a conflict. The DB unique constraints remain
 * the definitive guard if a race occurs between check and write.
 *
 * Constraints checked per swapField:
 *   'slot'    — uq_faculty_slot, uq_room_slot, uq_section_slot for BOTH entries
 *               (6 queries in one Promise.all)
 *   'faculty' — uq_faculty_slot for BOTH entries (2 queries)
 *   'room'    — uq_room_slot    for BOTH entries (2 queries)
 *
 * Transaction writes:
 *   1. UPDATE entry A — new swapField value, isManuallyEdited = true
 *   2. UPDATE entry B — new swapField value, isManuallyEdited = true
 *   3. INSERT ManualEditHistory for entry A (editType = 'swap')
 *   4. INSERT ManualEditHistory for entry B (editType = 'swap')
 *   5. DELETE constraint_violations for entry A
 *   6. DELETE constraint_violations for entry B
 *
 * Hard constraint recheck: performed in pre-validation via indexed findFirst
 * queries. Because no conflict was found there, no new hard violation rows are
 * inserted — clearing in steps 5–6 is sufficient.
 *
 * Soft violation recalculation: intentionally deferred. Soft constraints
 * (workload, room-type preference, etc.) require the full fitness engine
 * and are recalculated on the next scheduler run for this session.
 */

import { NextRequest, NextResponse } from 'next/server';
import { prisma }                    from '@/lib/prisma';
import { writeAuditLog }             from '@/lib/auditService';
import { swapTimetableEntriesSchema,
         formatZodErrors }           from '@/lib/validation';

// ── isPrismaKnownError — local helper, same pattern as publish route ──────────
function isPrismaKnownError(err: unknown): err is { code: string; meta?: unknown } {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    typeof (err as { code: unknown }).code === 'string'
  );
}

// ── Entry select reused for both load and response ────────────────────────────
const ENTRY_SELECT = {
  entryId:          true,
  sessionId:        true,
  session:          { select: { termId: true, status: true } },
  sectionId:        true,
  facultyId:        true,
  roomId:           true,
  slotId:           true,
  entryType:        true,
  isOverride:       true,
  isManuallyEdited: true,
} as const;

// Response select — omits session, sectionId (not needed by caller)
const RESPONSE_SELECT = {
  entryId:          true,
  sessionId:        true,
  facultyId:        true,
  roomId:           true,
  slotId:           true,
  entryType:        true,
  isOverride:       true,
  isManuallyEdited: true,
} as const;

// ── POST handler ──────────────────────────────────────────────────────────────

export async function POST(
  request: NextRequest,
): Promise<NextResponse> {
  try {
    // ── 1. Validate request body ────────────────────────────────────────────
    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, message: 'Request body must be valid JSON' },
        { status: 400 },
      );
    }

    const parsed = swapTimetableEntriesSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(parsed.error) },
        { status: 400 },
      );
    }

    const { entryIdA, entryIdB, swapField, editReason } = parsed.data;

    // ── 2. Extract authenticated userId (injected by middleware from JWT) ───
    const rawUserId = request.headers.get('x-user-id');
    const userId    = rawUserId ? parseInt(rawUserId, 10) : NaN;
    if (!rawUserId || isNaN(userId)) {
      return NextResponse.json(
        { success: false, message: 'Authentication required' },
        { status: 401 },
      );
    }

    // ── 3. Load both entries in parallel ───────────────────────────────────
    const [entryA, entryB] = await Promise.all([
      prisma.timetableEntry.findUnique({ where: { entryId: entryIdA }, select: ENTRY_SELECT }),
      prisma.timetableEntry.findUnique({ where: { entryId: entryIdB }, select: ENTRY_SELECT }),
    ]);

    if (!entryA) {
      return NextResponse.json(
        { success: false, message: `Timetable entry #${entryIdA} not found` },
        { status: 404 },
      );
    }
    if (!entryB) {
      return NextResponse.json(
        { success: false, message: `Timetable entry #${entryIdB} not found` },
        { status: 404 },
      );
    }

    // ── 4. Both entries must belong to the same session ────────────────────
    if (entryA.sessionId !== entryB.sessionId) {
      return NextResponse.json(
        {
          success: false,
          message: `Entries belong to different sessions ` +
                   `(#${entryA.sessionId} and #${entryB.sessionId}). ` +
                   'Swapping across sessions is not permitted.',
        },
        { status: 409 },
      );
    }

    // ── 5. Session status gate — only completed/published may be edited ─────
    const { status } = entryA.session;
    if (status !== 'completed' && status !== 'published') {
      const reason =
        status === 'running'
          ? 'Session is currently running. Wait for it to complete before editing.'
          : status === 'pending'
          ? 'Session has not been run yet. Run the session before making manual edits.'
          : `Session is in '${status}' state and cannot be edited.`;
      return NextResponse.json(
        { success: false, message: reason },
        { status: 409 },
      );
    }

    // ── 6. Pre-validate against unique constraints ──────────────────────────
    // Guard: swapping identical values is a no-op and should be rejected
    // explicitly. Without this check the transaction would write both rows
    // with the same value they already held, marking them isManuallyEdited
    // and inserting history records for a change that did not occur.
    if (swapField === 'faculty' && entryA.facultyId === entryB.facultyId) {
      return NextResponse.json(
        { success: false, message: 'Swap rejected: both entries already share the same faculty member. No change would occur.' },
        { status: 409 },
      );
    }
    if (swapField === 'room' && entryA.roomId === entryB.roomId) {
      return NextResponse.json(
        { success: false, message: 'Swap rejected: both entries already use the same room. No change would occur.' },
        { status: 409 },
      );
    }
    if (swapField === 'slot' && entryA.slotId === entryB.slotId) {
      return NextResponse.json(
        { success: false, message: 'Swap rejected: both entries are already in the same time slot. No change would occur.' },
        { status: 409 },
      );
    }

    // Both entries are excluded from every check (NOT: { entryId: { in: [A, B] } })
    // so that the values each entry is RELEASING do not falsely trigger a conflict.
    const excludeBoth = { entryId: { in: [entryIdA, entryIdB] } };
    const sid         = entryA.sessionId;

    if (swapField === 'slot') {
      // MySQL InnoDB checks secondary unique indexes immediately after each
      // ha_update_row() call (InnoDB does not implement start_bulk_update,
      // so will_batch is always false — sql_update.cc uses the non-batched
      // path). A slot swap where A and B share the same room or same faculty
      // produces a transient duplicate key in the intermediate state (after
      // A's slot is updated but before B's slot is released), triggering
      // P2002. There is no deferred constraint mechanism in MySQL InnoDB
      // (unlike PostgreSQL's DEFERRABLE INITIALLY DEFERRED). These cases
      // must be rejected explicitly. The admin can achieve the same result
      // via two individual PATCH edits: move A to any free slot, then move
      // B to A's original slot.
      if (entryA.roomId === entryB.roomId) {
        return NextResponse.json(
          {
            success: false,
            message: 'Slot swap rejected: both entries use the same room. ' +
                     'MySQL cannot execute this swap without a transient unique-key ' +
                     'conflict. Use two individual edits to achieve the same result.',
          },
          { status: 409 },
        );
      }
      if (entryA.facultyId === entryB.facultyId) {
        return NextResponse.json(
          {
            success: false,
            message: 'Slot swap rejected: both entries share the same faculty member. ' +
                     'MySQL cannot execute this swap without a transient unique-key ' +
                     'conflict. Use two individual edits to achieve the same result.',
          },
          { status: 409 },
        );
      }

      // A moves to slotId_B, B moves to slotId_A.
      // Check all three unique constraints for both entries' new positions.
      const [
        aFaculty, aRoom, aSection,
        bFaculty, bRoom, bSection,
      ] = await Promise.all([
        // A at entryB's slot
        prisma.timetableEntry.findFirst({
          where: { sessionId: sid, facultyId: entryA.facultyId, slotId: entryB.slotId, NOT: excludeBoth },
          select: { entryId: true, section: { select: { sectionLabel: true } } },
        }),
        prisma.timetableEntry.findFirst({
          where: { sessionId: sid, roomId: entryA.roomId, slotId: entryB.slotId, NOT: excludeBoth },
          select: { entryId: true, section: { select: { sectionLabel: true } } },
        }),
        prisma.timetableEntry.findFirst({
          where: { sessionId: sid, sectionId: entryA.sectionId, slotId: entryB.slotId, NOT: excludeBoth },
          select: { entryId: true, section: { select: { sectionLabel: true } } },
        }),
        // B at entryA's slot
        prisma.timetableEntry.findFirst({
          where: { sessionId: sid, facultyId: entryB.facultyId, slotId: entryA.slotId, NOT: excludeBoth },
          select: { entryId: true, section: { select: { sectionLabel: true } } },
        }),
        prisma.timetableEntry.findFirst({
          where: { sessionId: sid, roomId: entryB.roomId, slotId: entryA.slotId, NOT: excludeBoth },
          select: { entryId: true, section: { select: { sectionLabel: true } } },
        }),
        prisma.timetableEntry.findFirst({
          where: { sessionId: sid, sectionId: entryB.sectionId, slotId: entryA.slotId, NOT: excludeBoth },
          select: { entryId: true, section: { select: { sectionLabel: true } } },
        }),
      ]);

      if (aFaculty) return NextResponse.json({
        success: false,
        message: `Slot swap rejected: entry #${entryIdA}'s faculty is already assigned to ` +
                 `slot #${entryB.slotId} (entry #${aFaculty.entryId}, section ${aFaculty.section.sectionLabel}).`,
      }, { status: 409 });

      if (aRoom) return NextResponse.json({
        success: false,
        message: `Slot swap rejected: entry #${entryIdA}'s room is already occupied at ` +
                 `slot #${entryB.slotId} (entry #${aRoom.entryId}, section ${aRoom.section.sectionLabel}).`,
      }, { status: 409 });

      if (aSection) return NextResponse.json({
        success: false,
        message: `Slot swap rejected: entry #${entryIdA}'s section already has a class at ` +
                 `slot #${entryB.slotId} (entry #${aSection.entryId}).`,
      }, { status: 409 });

      if (bFaculty) return NextResponse.json({
        success: false,
        message: `Slot swap rejected: entry #${entryIdB}'s faculty is already assigned to ` +
                 `slot #${entryA.slotId} (entry #${bFaculty.entryId}, section ${bFaculty.section.sectionLabel}).`,
      }, { status: 409 });

      if (bRoom) return NextResponse.json({
        success: false,
        message: `Slot swap rejected: entry #${entryIdB}'s room is already occupied at ` +
                 `slot #${entryA.slotId} (entry #${bRoom.entryId}, section ${bRoom.section.sectionLabel}).`,
      }, { status: 409 });

      if (bSection) return NextResponse.json({
        success: false,
        message: `Slot swap rejected: entry #${entryIdB}'s section already has a class at ` +
                 `slot #${entryA.slotId} (entry #${bSection.entryId}).`,
      }, { status: 409 });

    } else if (swapField === 'faculty') {
      // A receives entryB's faculty at A's current slot; B receives A's faculty at B's slot.
      const [aFaculty, bFaculty] = await Promise.all([
        prisma.timetableEntry.findFirst({
          where: { sessionId: sid, facultyId: entryB.facultyId, slotId: entryA.slotId, NOT: excludeBoth },
          select: { entryId: true, section: { select: { sectionLabel: true } } },
        }),
        prisma.timetableEntry.findFirst({
          where: { sessionId: sid, facultyId: entryA.facultyId, slotId: entryB.slotId, NOT: excludeBoth },
          select: { entryId: true, section: { select: { sectionLabel: true } } },
        }),
      ]);

      if (aFaculty) return NextResponse.json({
        success: false,
        message: `Faculty swap rejected: the faculty from entry #${entryIdB} is already ` +
                 `assigned to slot #${entryA.slotId} ` +
                 `(entry #${aFaculty.entryId}, section ${aFaculty.section.sectionLabel}).`,
      }, { status: 409 });

      if (bFaculty) return NextResponse.json({
        success: false,
        message: `Faculty swap rejected: the faculty from entry #${entryIdA} is already ` +
                 `assigned to slot #${entryB.slotId} ` +
                 `(entry #${bFaculty.entryId}, section ${bFaculty.section.sectionLabel}).`,
      }, { status: 409 });

    } else {
      // swapField === 'room'
      // A receives entryB's room at A's current slot; B receives A's room at B's slot.
      const [aRoom, bRoom] = await Promise.all([
        prisma.timetableEntry.findFirst({
          where: { sessionId: sid, roomId: entryB.roomId, slotId: entryA.slotId, NOT: excludeBoth },
          select: { entryId: true, section: { select: { sectionLabel: true } } },
        }),
        prisma.timetableEntry.findFirst({
          where: { sessionId: sid, roomId: entryA.roomId, slotId: entryB.slotId, NOT: excludeBoth },
          select: { entryId: true, section: { select: { sectionLabel: true } } },
        }),
      ]);

      if (aRoom) return NextResponse.json({
        success: false,
        message: `Room swap rejected: the room from entry #${entryIdB} is already ` +
                 `occupied at slot #${entryA.slotId} ` +
                 `(entry #${aRoom.entryId}, section ${aRoom.section.sectionLabel}).`,
      }, { status: 409 });

      if (bRoom) return NextResponse.json({
        success: false,
        message: `Room swap rejected: the room from entry #${entryIdA} is already ` +
                 `occupied at slot #${entryB.slotId} ` +
                 `(entry #${bRoom.entryId}, section ${bRoom.section.sectionLabel}).`,
      }, { status: 409 });
    }

    // ── 7. Atomic transaction: swap, record history, clear violations ───────
    const result = await prisma.$transaction(async (tx) => {
      // Resolve the field key and current values for each entry.
      const fieldKey = swapField === 'slot' ? 'slotId'
                     : swapField === 'faculty' ? 'facultyId'
                     : 'roomId';

      const aOldValue = entryA[fieldKey] as number;
      const bOldValue = entryB[fieldKey] as number;

      // Map the Prisma field name to its DB column name for the raw SQL.
      // Column names are controlled constants — no user input reaches this map.
      // UPDATE entry A — receives B's old value.
      const updatedA = await tx.timetableEntry.update({
        where: { entryId: entryIdA },
        data:  { [fieldKey]: bOldValue, isManuallyEdited: true },
        select: RESPONSE_SELECT,
      });

      // UPDATE entry B — receives A's old value.
      const updatedB = await tx.timetableEntry.update({
        where: { entryId: entryIdB },
        data:  { [fieldKey]: aOldValue, isManuallyEdited: true },
        select: RESPONSE_SELECT,
      });

      // Build changeSummary for each entry — null when (theoretically) empty.
      // For a swap there is always exactly one changed field per entry.
      const changeSummaryA = { [swapField]: { previous: aOldValue, new: bOldValue } };
      const changeSummaryB = { [swapField]: { previous: bOldValue, new: aOldValue } };

      // INSERT ManualEditHistory for entry A.
      const historyA = await tx.manualEditHistory.create({
        data: {
          entryId:   entryIdA,
          editedBy:  userId,
          editType:  'swap',
          editReason: editReason ?? null,
          changeSummary: changeSummaryA,

          previousFacultyId: swapField === 'faculty' ? aOldValue : null,
          previousRoomId:    swapField === 'room'    ? aOldValue : null,
          previousSlotId:    swapField === 'slot'    ? aOldValue : null,

          newFacultyId: swapField === 'faculty' ? bOldValue : null,
          newRoomId:    swapField === 'room'    ? bOldValue : null,
          newSlotId:    swapField === 'slot'    ? bOldValue : null,
        },
        select: { editId: true },
      });

      // INSERT ManualEditHistory for entry B.
      const historyB = await tx.manualEditHistory.create({
        data: {
          entryId:   entryIdB,
          editedBy:  userId,
          editType:  'swap',
          editReason: editReason ?? null,
          changeSummary: changeSummaryB,

          previousFacultyId: swapField === 'faculty' ? bOldValue : null,
          previousRoomId:    swapField === 'room'    ? bOldValue : null,
          previousSlotId:    swapField === 'slot'    ? bOldValue : null,

          newFacultyId: swapField === 'faculty' ? aOldValue : null,
          newRoomId:    swapField === 'room'    ? aOldValue : null,
          newSlotId:    swapField === 'slot'    ? aOldValue : null,
        },
        select: { editId: true },
      });

      // DELETE stale constraint violations for both entries.
      await tx.constraintViolation.deleteMany({ where: { entryId: entryIdA } });
      await tx.constraintViolation.deleteMany({ where: { entryId: entryIdB } });

      return { entryA: updatedA, entryB: updatedB,
               editIdA: historyA.editId, editIdB: historyB.editId,
               changeSummaryA, changeSummaryB };
    });

    // Best-effort audit write — one record for the swap operation.
    await writeAuditLog({
      entityType:  'timetable_entry',
      entityId:    entryIdA,
      action:      'swap',
      performedBy: userId,
      termId:      entryA.session.termId,
      sessionId:   entryA.sessionId,
      oldValue:    { [entryIdA]: result.changeSummaryA, [entryIdB]: result.changeSummaryB },
      metadata:    { entryIdA, entryIdB, swapField,
                     manualEditHistoryIdA: result.editIdA,
                     manualEditHistoryIdB: result.editIdB },
    });

    return NextResponse.json({
      success: true,
      data:    { entryA: result.entryA, entryB: result.entryB },
    });

  } catch (err: unknown) {
    // P2002: unique constraint violation from a race condition between the
    // pre-validation check and the transaction write. Return 409 with context.
    if (isPrismaKnownError(err) && err.code === 'P2002') {
      return NextResponse.json(
        {
          success: false,
          message: 'Swap rejected: the new position conflicts with another entry ' +
                   '(concurrent modification). Please reload and try again.',
        },
        { status: 409 },
      );
    }

    // P2003: foreign key constraint failure. The only FK that can fail here is
    // editedBy → users.user_id (ON DELETE RESTRICT), meaning the authenticated
    // user's account was deleted after their JWT was issued.
    if (isPrismaKnownError(err) && err.code === 'P2003') {
      return NextResponse.json(
        {
          success: false,
          message: 'Swap rejected: the authenticated user account no longer exists. ' +
                   'Please sign out and sign in again.',
        },
        { status: 400 },
      );
    }

    console.error('POST /api/timetable-entries/swap error:', err);
    return NextResponse.json(
      { success: false, message: 'Failed to swap timetable entries' },
      { status: 500 },
    );
  }
}