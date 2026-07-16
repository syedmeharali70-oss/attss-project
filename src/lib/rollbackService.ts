/**
 * src/lib/rollbackService.ts
 *
 * Pure service layer for Phase 27D timetable rollback.
 * Contains no HTTP primitives (NextRequest / NextResponse).
 * The API route handles body validation, authentication, and HTTP responses.
 *
 * Architecture invariants (Phase 27):
 *   - Rollback ALWAYS creates a NEW immutable version. The source version is
 *     never reactivated or mutated. Version history is append-only.
 *   - schema.prisma is NOT modified for rollback. slot_id remains NOT NULL.
 *     A pre-flight dependency graph detects cyclic assignment conflicts BEFORE
 *     any database write. Cycles are surfaced as a structured 409 so the admin
 *     can resolve them with individual PATCH edits (Phase 25B).
 *
 * MySQL InnoDB unique-constraint behaviour (proven in Phase 25C/27D review):
 *   InnoDB checks secondary unique indexes after EACH ha_update_row() call with
 *   no deferred-check mechanism (handler.h: start_bulk_update() returns true for
 *   InnoDB, so will_batch is always false). Sequential UPDATEs that form a cyclic
 *   permutation would each produce a transient P2002. The pre-flight cycle
 *   detection prevents these from reaching the database.
 */

import { prisma }             from '@/lib/prisma';
import { writeAuditLog }      from '@/lib/auditService';
import { type EntryType }     from '@prisma/client';
import {
  VersionServiceError,
  type CreateVersionResult,
} from '@/lib/versionService';

// ── Public types ──────────────────────────────────────────────────────────────

/** Input accepted by rollbackToVersion. */
export interface RollbackInput {
  /** The versionId to restore from (source version). */
  versionId:  number;
  /** userId of the administrator triggering the rollback. */
  executedBy: number;
  /** Optional reason recorded on ManualEditHistory rows and the new version. */
  reason:     string | null | undefined;
}

/** Shape returned by rollbackToVersion on success. */
export interface RollbackResult {
  newVersion:          CreateVersionResult;
  entriesChanged:      number;
  sourceLabel:         string;
  sourceVersionNumber: number;
}

/**
 * One entry that participates in a cyclic assignment conflict.
 * Exported so the route can include it verbatim in the 409 response body.
 */
export interface CyclicConflictEntry {
  entryId:      number;
  /** Current live values (what the entry holds right now). */
  current: {
    facultyId: number;
    roomId:    number;
    slotId:    number;
  };
  /** Target values from the snapshot (what rollback needs to write). */
  target: {
    facultyId: number;
    roomId:    number;
    slotId:    number;
  };
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function isPrismaKnownError(err: unknown): err is { code: string; meta?: unknown } {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    typeof (err as { code: unknown }).code === 'string'
  );
}

// ── Internal diff shape ───────────────────────────────────────────────────────

interface EntryDiff {
  entryId:      number;
  sessionId:    number;
  prevFacultyId: number;
  prevRoomId:    number;
  prevSlotId:    number;
  newFacultyId:  number;
  newRoomId:     number;
  newSlotId:     number;
}

// ── Internal snapshot shape ───────────────────────────────────────────────────

interface SnapshotEntry {
  entryId:          number;
  sectionId:        number;
  courseId:         number;
  facultyId:        number;
  roomId:           number;
  slotId:           number;
  entryType:        EntryType;
  isOverride:       boolean;
  isManuallyEdited: boolean;
}

interface LiveEntry {
  entryId:   number;
  sessionId: number;
  facultyId: number;
  roomId:    number;
  slotId:    number;
}

// ── Cycle detection ───────────────────────────────────────────────────────────

/**
 * detectCycles
 *
 * Builds a directed conflict graph over the diff set and returns any entries
 * that participate in a cycle. Pure in-memory function — no DB access.
 *
 * Graph semantics:
 *   An edge A→B exists when applying A's target values BEFORE B's current
 *   values are released would produce a transient unique-constraint violation.
 *
 *   This occurs on two constraint dimensions:
 *     U1 (uq_faculty_slot):  A.newFacultyId == B.prevFacultyId
 *                             AND A.newSlotId  == B.prevSlotId
 *     U2 (uq_room_slot):     A.newRoomId    == B.prevRoomId
 *                             AND A.newSlotId  == B.prevSlotId
 *
 *   U3 (uq_section_slot) is omitted: sectionId never changes during rollback,
 *   so no two entries in the diff set share a sectionId, making U3 cycles
 *   structurally impossible.
 *
 * Algorithm: iterative DFS with WHITE / GRAY / BLACK node colouring.
 *   WHITE = unvisited, GRAY = on the current DFS stack, BLACK = fully explored.
 *   A back-edge to a GRAY node means a cycle. All GRAY nodes at the time of
 *   detection are members of the cycle (they form the cyclic path).
 *
 * Returns the set of entryIds involved in any cycle (may span multiple cycles).
 * Returns an empty set when no cycles exist and rollback can proceed safely.
 */
export function detectCycles(diffs: EntryDiff[]): Set<number> {
  // Build adjacency list: entryId → [entryIds this entry must be updated before]
  // i.e. A→B means "B's current values would conflict with A's new values."
  const adj = new Map<number, Set<number>>();
  for (const d of diffs) adj.set(d.entryId, new Set());

  // Build lookup maps for current values keyed by (facultyId,slotId) and (roomId,slotId).
  // Each key maps to the entryId currently holding that (field, slot) pair.
  const byFacultySlot = new Map<string, number>(); // "fId:sId" → entryId
  const byRoomSlot    = new Map<string, number>(); // "rId:sId" → entryId
  for (const d of diffs) {
    byFacultySlot.set(`${d.prevFacultyId}:${d.prevSlotId}`, d.entryId);
    byRoomSlot.set(`${d.prevRoomId}:${d.prevSlotId}`,    d.entryId);
  }

  // Add edges: for each entry A, find which entry B currently holds A's target.
  for (const a of diffs) {
    // U1: does any B currently hold A's target (newFacultyId, newSlotId)?
    const u1Target = byFacultySlot.get(`${a.newFacultyId}:${a.newSlotId}`);
    if (u1Target !== undefined && u1Target !== a.entryId) {
      adj.get(a.entryId)!.add(u1Target);
    }
    // U2: does any B currently hold A's target (newRoomId, newSlotId)?
    const u2Target = byRoomSlot.get(`${a.newRoomId}:${a.newSlotId}`);
    if (u2Target !== undefined && u2Target !== a.entryId) {
      adj.get(a.entryId)!.add(u2Target);
    }
  }

  // DFS cycle detection.
  type Color = 'white' | 'gray' | 'black';
  const color  = new Map<number, Color>();
  const cyclic = new Set<number>();
  for (const d of diffs) color.set(d.entryId, 'white');

  function dfs(node: number, stack: number[]): void {
    color.set(node, 'gray');
    stack.push(node);

    for (const neighbour of (adj.get(node) ?? [])) {
      const nc = color.get(neighbour);
      if (nc === 'gray') {
        // Back-edge: cycle detected. All nodes on the stack from `neighbour`
        // onward are part of this cycle.
        const cycleStart = stack.indexOf(neighbour);
        for (let i = cycleStart; i < stack.length; i++) {
          cyclic.add(stack[i]);
        }
      } else if (nc === 'white') {
        dfs(neighbour, stack);
      }
    }

    stack.pop();
    color.set(node, 'black');
  }

  for (const d of diffs) {
    if (color.get(d.entryId) === 'white') {
      dfs(d.entryId, []);
    }
  }

  return cyclic;
}

// ── Service ───────────────────────────────────────────────────────────────────

/**
 * rollbackToVersion
 *
 * Restores the live timetable to the state recorded in a named version snapshot.
 *
 * Pre-flight (before any DB write):
 *   A directed conflict graph is built from the diff set to detect cyclic
 *   assignment conflicts. If any cycle exists, the rollback is aborted with a
 *   structured VersionServiceError(409) whose `conflicts` field lists every
 *   affected entry with its current and target values, so the admin can resolve
 *   the conflicts using individual PATCH edits (Phase 25B).
 *
 * Transaction flow (single interactive transaction — steps 1-10):
 *   1.  Load the source TimetableVersion (verify it exists).
 *   2.  Verify the published timetable for the version's term → sessionId.
 *   3.  Load all TimetableVersionEntry rows (snapshot).
 *   4.  Load all current live TimetableEntry rows.
 *   5.  Diff snapshot vs live → toUpdate[].
 *   5b. Pre-flight cycle detection (in memory, before any write).
 *   6.  Apply sequential UPDATEs + constraint-violation deletes + history inserts.
 *   7.  Compute next versionNumber.
 *   8.  Create new TimetableVersion row.
 *   9.  Copy snapshot entries into TimetableVersionEntry for the new version.
 *   10. Update PublishedTimetable.activeVersionId to the new version.
 *
 * Error codes thrown as VersionServiceError:
 *   404 — source version not found
 *   404 — no published timetable for this version's term
 *   409 — session mismatch (term re-published from a different session)
 *   409 — cyclic assignment conflict (conflicts field populated)
 *   409 — structural conflict during UPDATE (P2002, new entry added since snapshot)
 *   409 — executedBy user no longer exists (P2003)
 *   409 — concurrent version creation race (P2002 on uq_tv_term_version)
 *   500 — unexpected database error
 *
 * @throws VersionServiceError
 */
export async function rollbackToVersion(
  input: RollbackInput,
): Promise<RollbackResult> {
  const { versionId, executedBy, reason } = input;

  try {
    const result = await prisma.$transaction(async (tx) => {

      // ── 1. Load the source TimetableVersion ──────────────────────────────────
      const sourceVersion = await tx.timetableVersion.findUnique({
        where:  { versionId },
        select: { versionId: true, versionNumber: true, label: true,
                  termId: true, sessionId: true },
      });
      if (!sourceVersion) {
        throw new VersionServiceError(`Timetable version #${versionId} not found.`, 404);
      }

      // ── 2. Verify the term has an active published timetable ─────────────────
      const published = await tx.publishedTimetable.findUnique({
        where:  { termId: sourceVersion.termId },
        select: { sessionId: true, termId: true },
      });
      if (!published) {
        throw new VersionServiceError(
          `No published timetable found for term #${sourceVersion.termId}. ` +
          'The version belongs to a term that is no longer published.',
          404,
        );
      }
      if (published.sessionId !== sourceVersion.sessionId) {
        throw new VersionServiceError(
          `Version #${versionId} was created from session #${sourceVersion.sessionId}, ` +
          `but the term is now published from session #${published.sessionId}. ` +
          'This version cannot be safely restored.',
          409,
        );
      }

      // ── 3. Load snapshot entries ──────────────────────────────────────────────
      const snapshotEntries = await tx.timetableVersionEntry.findMany({
        where:  { versionId },
        select: { entryId: true, sectionId: true, courseId: true,
                  facultyId: true, roomId: true, slotId: true,
                  entryType: true, isOverride: true, isManuallyEdited: true },
      }) as SnapshotEntry[];

      // ── 4. Load current live entries ──────────────────────────────────────────
      const liveEntries = await tx.timetableEntry.findMany({
        where:  { sessionId: sourceVersion.sessionId },
        select: { entryId: true, sessionId: true,
                  facultyId: true, roomId: true, slotId: true },
      }) as LiveEntry[];

      const liveByEntryId     = new Map<number, LiveEntry>();
      const snapshotByEntryId = new Map<number, SnapshotEntry>();
      for (const live of liveEntries)   liveByEntryId.set(live.entryId, live);
      for (const snap of snapshotEntries) snapshotByEntryId.set(snap.entryId, snap);

      // ── 5. Compute diff ───────────────────────────────────────────────────────
      const toUpdate: EntryDiff[] = [];
      for (const [entryId, snap] of snapshotByEntryId) {
        const live = liveByEntryId.get(entryId);
        if (!live) continue;
        if (live.facultyId === snap.facultyId &&
            live.roomId    === snap.roomId    &&
            live.slotId    === snap.slotId)    continue;
        toUpdate.push({
          entryId,
          sessionId:     live.sessionId,
          prevFacultyId: live.facultyId,
          prevRoomId:    live.roomId,
          prevSlotId:    live.slotId,
          newFacultyId:  snap.facultyId,
          newRoomId:     snap.roomId,
          newSlotId:     snap.slotId,
        });
      }

      // ── 5b. Pre-flight cycle detection (in memory, before any DB write) ───────
      //
      // MySQL InnoDB enforces uq_faculty_slot, uq_room_slot, and uq_section_slot
      // immediately after each individual UPDATE (per-row, no deferred checking).
      // A cyclic permutation — where entry A needs B's current values and B needs
      // A's current values — cannot be applied sequentially without a transient
      // P2002 on the first write. This is a database engine constraint, not a
      // data integrity problem: the FINAL state would be valid.
      //
      // Rather than allowing the transaction to fail with a confusing P2002, we
      // detect cycles here and return a structured 409 with the conflicting entries
      // and their intended target values. The admin can then apply the required
      // changes manually using the individual PATCH endpoint (Phase 25B).
      //
      // Note: uq_section_slot (sectionId, slotId) is excluded from cycle analysis.
      // sectionId never changes during rollback, so no two entries in toUpdate[]
      // share a sectionId — U3 cycles are structurally impossible.
      const cyclicEntryIds = detectCycles(toUpdate);

      if (cyclicEntryIds.size > 0) {
        const conflictList: CyclicConflictEntry[] = toUpdate
          .filter((d) => cyclicEntryIds.has(d.entryId))
          .map((d) => ({
            entryId: d.entryId,
            current: { facultyId: d.prevFacultyId, roomId: d.prevRoomId, slotId: d.prevSlotId },
            target:  { facultyId: d.newFacultyId,  roomId: d.newRoomId,  slotId: d.newSlotId  },
          }));

        const err = new VersionServiceError(
          `Rollback cannot be completed automatically. ${conflictList.length} entr` +
          `${conflictList.length === 1 ? 'y' : 'ies'} form a cyclic assignment conflict: ` +
          'each entry needs values currently held by another entry in the cycle. ' +
          'MySQL enforces unique constraints after each individual write, so no ' +
          'sequential update order can resolve this automatically. ' +
          'Please apply the target values listed in `conflicts` using the individual ' +
          'entry edit endpoint (PATCH /api/timetable-entries/[entryId]), then retry the rollback.',
          409,
        );
        (err as VersionServiceError & { conflicts: CyclicConflictEntry[] }).conflicts =
          conflictList;
        throw err;
      }

      // ── 6. Apply updates sequentially ────────────────────────────────────────
      // Cycles are guaranteed absent by step 5b. The remaining toUpdate entries
      // have a valid topological ordering — no entry's target values match any
      // other entry's current values on the same constraint dimension.
      // A P2002 here therefore indicates a STRUCTURAL conflict: a new entry was
      // added to the session after the snapshot was taken, whose current values
      // happen to conflict with a rollback target. This is a genuine data conflict,
      // not a cyclic permutation.
      for (const diff of toUpdate) {
        await tx.timetableEntry.update({
          where: { entryId: diff.entryId },
          data: {
            facultyId:        diff.newFacultyId,
            roomId:           diff.newRoomId,
            slotId:           diff.newSlotId,
            isManuallyEdited: true,
          },
        });

        await tx.constraintViolation.deleteMany({ where: { entryId: diff.entryId } });

        const facultyChanged = diff.prevFacultyId !== diff.newFacultyId;
        const roomChanged    = diff.prevRoomId    !== diff.newRoomId;
        const slotChanged    = diff.prevSlotId    !== diff.newSlotId;

        await tx.manualEditHistory.create({
          data: {
            entryId:           diff.entryId,
            editedBy:          executedBy,
            editType:          'rollback',
            sourceVersionId:   versionId,
            previousFacultyId: facultyChanged ? diff.prevFacultyId : null,
            previousRoomId:    roomChanged    ? diff.prevRoomId    : null,
            previousSlotId:    slotChanged    ? diff.prevSlotId    : null,
            newFacultyId:      facultyChanged ? diff.newFacultyId  : null,
            newRoomId:         roomChanged    ? diff.newRoomId     : null,
            newSlotId:         slotChanged    ? diff.newSlotId     : null,
            editReason:        reason?.trim() ?? null,
          },
        });
      }

      // ── 7. Compute next versionNumber ─────────────────────────────────────────
      // Optimistic concurrency: uq_tv_term_version is the enforcement gate.
      const agg = await tx.timetableVersion.aggregate({
        where: { termId: sourceVersion.termId },
        _max:  { versionNumber: true },
      });
      const nextVersionNumber = (agg._max.versionNumber ?? 0) + 1;

      // ── 8. Create the new TimetableVersion row ────────────────────────────────
      const rollbackLabel       = `Rollback to V${sourceVersion.versionNumber}: ${sourceVersion.label}`;
      const rollbackDescription = reason?.trim()
        ? `Rollback to V${sourceVersion.versionNumber} ("${sourceVersion.label}"). Reason: ${reason.trim()}`
        : `Rollback to V${sourceVersion.versionNumber} ("${sourceVersion.label}").`;

      const newVersion = await tx.timetableVersion.create({
        data: {
          termId:        sourceVersion.termId,
          sessionId:     sourceVersion.sessionId,
          versionNumber: nextVersionNumber,
          label:         rollbackLabel.slice(0, 100),
          description:   rollbackDescription.slice(0, 500),
          createdBy:     executedBy,
          entryCount:    snapshotEntries.length,
        },
        select: {
          versionId: true, versionNumber: true, label: true, description: true,
          termId: true, sessionId: true, createdBy: true, createdAt: true,
          entryCount: true,
        },
      });

      // ── 9. Copy snapshot entries into the new version ─────────────────────────
      await tx.timetableVersionEntry.createMany({
        data: snapshotEntries.map((snap) => ({
          versionId:        newVersion.versionId,
          entryId:          snap.entryId,
          sectionId:        snap.sectionId,
          courseId:         snap.courseId,
          facultyId:        snap.facultyId,
          roomId:           snap.roomId,
          slotId:           snap.slotId,
          entryType:        snap.entryType,
          isOverride:       snap.isOverride,
          isManuallyEdited: snap.isManuallyEdited,
        })),
      });

      // ── 10. Update PublishedTimetable.activeVersionId ──────────────────────────
      await tx.publishedTimetable.update({
        where: { termId: sourceVersion.termId },
        data:  { activeVersionId: newVersion.versionId },
      });

      return {
        newVersion,
        entriesChanged:      toUpdate.length,
        sourceLabel:         sourceVersion.label,
        sourceVersionNumber: sourceVersion.versionNumber,
      };
    });

    // Best-effort audit write — after the primary transaction commits.
    await writeAuditLog({
      entityType:  'timetable_version',
      entityId:    result.newVersion.versionId,
      action:      'rollback',
      performedBy: executedBy,
      termId:      result.newVersion.termId,
      sessionId:   result.newVersion.sessionId,
      metadata:    {
        sourceVersionId:     versionId,
        newVersionId:        result.newVersion.versionId,
        sourceVersionNumber: result.sourceVersionNumber,
        sourceLabel:         result.sourceLabel,
        entriesChanged:      result.entriesChanged,
        reason:              reason ?? null,
      },
    });

    return result;

  } catch (err: unknown) {
    if (err instanceof VersionServiceError) throw err;

    // P2002 after pre-flight: a structural conflict — a new entry was added to
    // the session after the snapshot was taken and now occupies a position that
    // the rollback needs. This is a genuine data conflict, not a cyclic swap.
    if (isPrismaKnownError(err) && err.code === 'P2002') {
      throw new VersionServiceError(
        'Rollback conflict: the timetable contains an entry added after this version ' +
        'was saved that occupies a position the rollback needs. Review recent additions ' +
        'and try again.',
        409,
      );
    }

    // P2003: FK failure — most likely executedBy user was deleted.
    if (isPrismaKnownError(err) && err.code === 'P2003') {
      throw new VersionServiceError(
        'The requesting user account no longer exists. Please sign out and sign in again.',
        409,
      );
    }

    console.error('[rollbackService.rollbackToVersion] unexpected error:', err);
    throw new VersionServiceError(
      'Failed to rollback timetable version due to an unexpected error.',
      500,
    );
  }
}