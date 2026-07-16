/**
 * src/app/api/timetable-entries/[entryId]/route.ts
 *
 * PATCH /api/timetable-entries/[entryId]
 *
 * Manually edits a single timetable entry's mutable FK fields: facultyId,
 * roomId, and/or slotId. At least one must be provided.
 *
 * The three structural fields (sessionId, sectionId, courseId) are immutable
 * via this endpoint — changing them would constitute a delete-and-recreate, not
 * an edit.
 *
 * Authorization: ADMIN only. Covered by the existing
 * '/api/timetable-entries': ['ADMIN'] middleware prefix — no new entry required.
 *
 * Pre-validation checks all three unique constraints against the effective
 * new position (excluding the entry being edited) to provide a descriptive
 * 409 before entering the transaction. The unique constraints on the table
 * serve as the definitive guard if a race occurs between check and write.
 *
 * Transaction writes:
 *   1. timetable_entries UPDATE — new field values + is_manually_edited = true
 *   2. manual_edit_history INSERT — self-contained before/after diff
 *   3. constraint_violations DELETE — clear stale violations for this entry
 *
 * Hard constraint recheck: performed in step 7 (pre-validation) via three
 * indexed findFirst queries against the unique constraints. Because no
 * conflict was found there, no new hard violation row is inserted.
 * Clearing stale violations in step 3 is therefore sufficient.
 * If a race condition bypasses pre-validation, the P2002 from the DB
 * unique constraint is caught and returned as 409.
 *
 * Soft violation recalculation: intentionally deferred. Soft constraints
 * (workload, room-type preference, etc.) require the full fitness engine
 * and are recalculated on the next scheduler run for this session.
 */

import { NextRequest, NextResponse } from 'next/server';
import { prisma }                    from '@/lib/prisma';
import { Prisma }                    from '@prisma/client';
import { editTimetableEntrySchema,
         formatZodErrors }           from '@/lib/validation';
import { writeAuditLog }             from '@/lib/auditService';

// ── isPrismaKnownError — local helper, same pattern as publish route ──────────
function isPrismaKnownError(err: unknown): err is { code: string; meta?: unknown } {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    typeof (err as { code: unknown }).code === 'string'
  );
}

// ── PATCH handler ─────────────────────────────────────────────────────────────

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ entryId: string }> },
): Promise<NextResponse> {
  try {
    const { entryId: rawEntryId } = await params;
    // ── 1. Validate entryId URL param ──────────────────────────────────────
    const entryId = parseInt(rawEntryId, 10);
    if (isNaN(entryId) || entryId <= 0) {
      return NextResponse.json(
        { success: false, message: 'entryId must be a positive integer' },
        { status: 400 },
      );
    }

    // ── 2. Validate request body ────────────────────────────────────────────
    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, message: 'Request body must be valid JSON' },
        { status: 400 },
      );
    }

    const parsed = editTimetableEntrySchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(parsed.error) },
        { status: 400 },
      );
    }

    const { facultyId: newFacultyId, roomId: newRoomId, slotId: newSlotId, editReason } =
      parsed.data;

    // ── 3. Extract authenticated userId (injected by middleware from JWT) ───
    const rawUserId = request.headers.get('x-user-id');
    const userId    = rawUserId ? parseInt(rawUserId, 10) : NaN;
    if (!rawUserId || isNaN(userId)) {
      return NextResponse.json(
        { success: false, message: 'Authentication required' },
        { status: 401 },
      );
    }

    // ── 4. Load the entry ───────────────────────────────────────────────────
    const entry = await prisma.timetableEntry.findUnique({
      where:  { entryId },
      select: {
        entryId:    true,
        sessionId:  true,
        sectionId:  true,
        facultyId:  true,
        roomId:     true,
        slotId:     true,
        entryType:  true,
        isOverride: true,
        isManuallyEdited: true,
        session: { select: { status: true, termId: true } },
      },
    });

    if (!entry) {
      return NextResponse.json(
        { success: false, message: `Timetable entry #${entryId} not found` },
        { status: 404 },
      );
    }

    // ── 5. Session status gate — only completed/published may be edited ─────
    // All other states return 409: the resource state (not the request) is the
    // blocker, consistent with Phase 16B's established session-status pattern.
    const { status } = entry.session;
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

    // ── 6. Compute effective new position ───────────────────────────────────
    // For each mutable field: use the body value if provided, else keep current.
    const effectiveFacultyId = newFacultyId ?? entry.facultyId;
    const effectiveRoomId    = newRoomId    ?? entry.roomId;
    const effectiveSlotId    = newSlotId    ?? entry.slotId;

    // ── 7. Pre-validate against unique constraints ──────────────────────────
    // Run all three checks in parallel — each uses the composite index on
    // that constraint. Excluding the entry being edited (NOT entryId = X).
    // This is the fast-path check; the DB unique constraints remain the
    // definitive guard against race conditions.
    const [facultyConflict, roomConflict, sectionConflict] = await Promise.all([
      // uq_faculty_slot: (sessionId, facultyId, slotId)
      prisma.timetableEntry.findFirst({
        where: {
          sessionId: entry.sessionId,
          facultyId: effectiveFacultyId,
          slotId:    effectiveSlotId,
          NOT:       { entryId },
        },
        select: { entryId: true, section: { select: { sectionLabel: true } } },
      }),

      // uq_room_slot: (sessionId, roomId, slotId)
      prisma.timetableEntry.findFirst({
        where: {
          sessionId: entry.sessionId,
          roomId:    effectiveRoomId,
          slotId:    effectiveSlotId,
          NOT:       { entryId },
        },
        select: { entryId: true, section: { select: { sectionLabel: true } } },
      }),

      // uq_section_slot: (sessionId, sectionId, slotId)
      prisma.timetableEntry.findFirst({
        where: {
          sessionId: entry.sessionId,
          sectionId: entry.sectionId,     // sectionId is not mutable
          slotId:    effectiveSlotId,
          NOT:       { entryId },
        },
        select: { entryId: true, section: { select: { sectionLabel: true } } },
      }),
    ]);

    if (facultyConflict) {
      return NextResponse.json(
        {
          success: false,
          message: `Faculty double-booking conflict: this faculty member is already ` +
                   `assigned to slot #${effectiveSlotId} ` +
                   `(entry #${facultyConflict.entryId}, ` +
                   `section ${facultyConflict.section.sectionLabel}).`,
        },
        { status: 409 },
      );
    }

    if (roomConflict) {
      return NextResponse.json(
        {
          success: false,
          message: `Room double-booking conflict: room #${effectiveRoomId} is already ` +
                   `occupied at slot #${effectiveSlotId} ` +
                   `(entry #${roomConflict.entryId}, ` +
                   `section ${roomConflict.section.sectionLabel}).`,
        },
        { status: 409 },
      );
    }

    if (sectionConflict) {
      return NextResponse.json(
        {
          success: false,
          message: `Section double-booking conflict: this section already has a class ` +
                   `at slot #${effectiveSlotId} ` +
                   `(entry #${sectionConflict.entryId}).`,
        },
        { status: 409 },
      );
    }

    // ── 8. Atomic transaction: update entry, record history, clear violations
    const updated = await prisma.$transaction(async (tx) => {
      // Build the update payload — only include fields that are changing.
      const updateData: {
        facultyId?: number;
        roomId?:    number;
        slotId?:    number;
        isManuallyEdited: boolean;
      } = { isManuallyEdited: true };

      if (newFacultyId !== undefined) updateData.facultyId = newFacultyId;
      if (newRoomId    !== undefined) updateData.roomId    = newRoomId;
      if (newSlotId    !== undefined) updateData.slotId    = newSlotId;

      const updatedEntry = await tx.timetableEntry.update({
        where: { entryId },
        data:  updateData,
        select: {
          entryId:         true,
          sessionId:       true,
          facultyId:       true,
          roomId:          true,
          slotId:          true,
          entryType:       true,
          isOverride:      true,
          isManuallyEdited: true,
        },
      });

      // Record the self-contained before/after diff in ManualEditHistory.
      // Only populate the previous/new typed columns for values that changed.
      //
      // changeSummary: structured JSON keyed by changed field name. Each entry
      // is { previous: <old id>, new: <new id> }. Only changed fields appear —
      // no duplication of unchanged fields, no speculative metadata.
      // Complements the typed columns with a human-readable diff shape for
      // Phase 28 audit queries without requiring joins to resolve FK labels.
      const changeSummaryObj: Record<string, { previous: number; new: number }> = {};
      if (newFacultyId !== undefined) changeSummaryObj.faculty = { previous: entry.facultyId, new: newFacultyId };
      if (newRoomId    !== undefined) changeSummaryObj.room    = { previous: entry.roomId,    new: newRoomId };
      if (newSlotId    !== undefined) changeSummaryObj.slot    = { previous: entry.slotId,    new: newSlotId };
      const changeSummary = Object.keys(changeSummaryObj).length > 0 ? changeSummaryObj : null;

      const historyRow = await tx.manualEditHistory.create({
        data: {
          entryId,
          editedBy:  userId,
          editType:  'manual_edit',
          editReason: editReason ?? null,

          previousFacultyId: newFacultyId !== undefined ? entry.facultyId : null,
          previousRoomId:    newRoomId    !== undefined ? entry.roomId    : null,
          previousSlotId:    newSlotId    !== undefined ? entry.slotId    : null,

          newFacultyId: newFacultyId !== undefined ? newFacultyId : null,
          newRoomId:    newRoomId    !== undefined ? newRoomId    : null,
          newSlotId:    newSlotId    !== undefined ? newSlotId    : null,

          changeSummary: changeSummary ?? Prisma.DbNull,
        },
        select: { editId: true },
      });

      // Clear stale constraint violations for this entry.
      // Pre-validation confirmed no hard double-booking at the new position, so
      // no new violation row needs to be inserted. The unique constraint on the
      // table remains the definitive guard against any race condition.
      await tx.constraintViolation.deleteMany({
        where: { entryId },
      });

      return { updatedEntry, editId: historyRow.editId, changeSummary };
    });

    // Best-effort audit write — runs after the primary transaction commits.
    await writeAuditLog({
      entityType:  'timetable_entry',
      entityId:    entryId,
      action:      'manual_edit',
      performedBy: userId,
      termId:      entry.session.termId,
      sessionId:   entry.sessionId,
      oldValue:    updated.changeSummary,
      metadata:    { manualEditHistoryId: updated.editId },
    });

    return NextResponse.json({
      success: true,
      data:    updated.updatedEntry,
    });

  } catch (err: unknown) {
    // P2002: unique constraint violation from a race condition between the
    // pre-validation check and the transaction write. Return 409 with context.
    if (isPrismaKnownError(err) && err.code === 'P2002') {
      return NextResponse.json(
        {
          success: false,
          message: 'Edit rejected: the new position conflicts with another entry ' +
                   '(concurrent modification). Please reload and try again.',
        },
        { status: 409 },
      );
    }

    // P2003: foreign key constraint failure. In this route the only FK that can
    // fail is editedBy → users.user_id (ON DELETE RESTRICT), meaning the
    // authenticated user's account was deleted after their JWT was issued.
    if (isPrismaKnownError(err) && err.code === 'P2003') {
      return NextResponse.json(
        {
          success: false,
          message: 'Edit rejected: the authenticated user account no longer exists. ' +
                   'Please sign out and sign in again.',
        },
        { status: 400 },
      );
    }

    console.error('PATCH /api/timetable-entries/[entryId] error:', err);
    return NextResponse.json(
      { success: false, message: 'Failed to update timetable entry' },
      { status: 500 },
    );
  }
}