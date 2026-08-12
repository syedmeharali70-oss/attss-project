/**
 * src/lib/versionService.ts
 *
 * Pure service layer for Phase 27 timetable versioning.
 * Contains no HTTP primitives (NextRequest / NextResponse).
 * The API route (27C) is responsible for body validation,
 * authentication, and HTTP response shaping.
 *
 * Milestone 27B scope:
 *   createVersion — snapshot the current published timetable into
 *   TimetableVersion + TimetableVersionEntry inside a single transaction.
 *
 * Intentionally NOT implemented here (later milestones):
 *   - updateActiveVersionId on PublishedTimetable  (27C / later)
 *   - rollback                                     (27D)
 *   - diff computation                             (27E)
 *   - list / view queries                          (27C)
 */

import { prisma }          from '@/lib/prisma';
import { writeAuditLog }   from '@/lib/auditService';
import { type EntryType } from '@prisma/client';

// ── Types ─────────────────────────────────────────────────────────────────────

/** Input accepted by createVersion. */
export interface CreateVersionInput {
  /** The academic term whose published timetable will be snapshotted. */
  termId:      number;
  /** Admin-supplied name for this checkpoint (max 100 chars). */
  label:       string;
  /** Optional extended description (max 500 chars). */
  description: string | null | undefined;
  /** userId of the administrator triggering the snapshot. */
  createdBy:   number;
}

/** Shape returned by createVersion on success. */
export interface CreateVersionResult {
  versionId:     number;
  versionNumber: number;
  label:         string;
  description:   string | null;
  termId:        number;
  sessionId:     number;
  createdBy:     number;
  createdAt:     Date;
  entryCount:    number;
}

// ── Error sentinel ────────────────────────────────────────────────────────────

/** Typed error thrown by the service. The API layer converts this to HTTP. */
export class VersionServiceError extends Error {
  constructor(
    message: string,
    /** HTTP-equivalent status code for the API layer to use. */
    public readonly statusCode: 400 | 404 | 409 | 500,
  ) {
    super(message);
    this.name = 'VersionServiceError';
  }
}

// ── Prisma error helper ───────────────────────────────────────────────────────

function isPrismaKnownError(err: unknown): err is { code: string; meta?: unknown } {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    typeof (err as { code: unknown }).code === 'string'
  );
}

// ── Row shape for the snapshot SELECT ────────────────────────────────────────

/**
 * The minimal set of fields read from TimetableEntry for the snapshot.
 * FK-only — no joined display names, matching the architecture decision
 * documented in Phase 27 design (normalised storage, ON DELETE RESTRICT
 * on dimension FKs makes denormalisation unnecessary). durationMins is an
 * exception worth explaining: it is not a joined display label (like a
 * faculty name or course title would be) — it is the session's own true
 * duration, semantically owned by this row, and copying it here is exactly
 * what "snapshot" means for this table (see TimetableEntry.durationMins'
 * schema comment for the same reasoning at the source).
 */
interface EntrySnapshot {
  entryId:         number;
  sectionId:       number;
  courseId:        number;
  facultyId:       number;
  roomId:          number;
  slotId:          number;
  entryType:       EntryType;
  isOverride:      boolean;
  isManuallyEdited: boolean;
  durationMins:    number | null; // snapshotted true session duration — see schema comment
}

// ── Service ───────────────────────────────────────────────────────────────────

/**
 * createVersion
 *
 * Snapshots the current published timetable for a given academic term into
 * an immutable TimetableVersion + TimetableVersionEntry pair.
 *
 * Transaction flow (single interactive transaction — all steps share one
 * consistent view of the database):
 *   1. Resolve termId → PublishedTimetable → sessionId.
 *
 *   2. Fetch all TimetableEntry rows for sessionId — FK columns only.
 *
 *      b. Compute the next versionNumber:
 *         SELECT COALESCE(MAX(versionNumber), 0) + 1 WHERE termId = X.
 *         Optimistic concurrency — not serialization. MySQL REPEATABLE READ
 *         does not prevent two concurrent transactions from reading the same
 *         MAX and computing the same next number. The @@unique constraint
 *         uq_tv_term_version is the enforcement gate: the second INSERT gets
 *         P2002 and the transaction rolls back cleanly.
 *
 *      c. INSERT TimetableVersion row with entryCount = entries.length.
 *
 *      d. INSERT all TimetableVersionEntry rows via createMany in one call.
 *         MySQL generates a single multi-value INSERT statement, which is
 *         atomic and efficient for hundreds of rows.
 *
 * Error codes thrown as VersionServiceError:
 *   404 — no published timetable for termId
 *   404 — published timetable has no entries (cannot snapshot empty session)
 *   409 — concurrent version creation (P2002 on uq_tv_term_version)
 *   409 — createdBy user no longer exists (P2003 on fk_tv_created_by)
 *   500 — unexpected database error
 *
 * @throws VersionServiceError
 */
export async function createVersion(
  input: CreateVersionInput,
): Promise<CreateVersionResult> {
  const { termId, label, description, createdBy } = input;

  // ── Single interactive transaction ────────────────────────────────────────
  // All steps — including the PublishedTimetable lookup — run inside a single
  // transaction so every read shares one consistent view of the database.
  // This eliminates the window between an outside lookup and the transaction
  // start where state could change (relevant as future milestones modify
  // PublishedTimetable, e.g. updating activeVersionId in Milestone 27D).
  try {
    const result = await prisma.$transaction(async (tx) => {

      // ── 1. Resolve termId → published session ──────────────────────────────
      // PublishedTimetable has @@unique(termId) — at most one row per term.
      const published = await tx.publishedTimetable.findUnique({
        where:  { termId },
        select: { sessionId: true },
      });
      if (!published) {
        throw new VersionServiceError(
          `No published timetable found for term #${termId}. ` +
          'A timetable must be published before a version can be saved.',
          404,
        );
      }
      const { sessionId } = published;

      // ── 2. Fetch live entries for the session ───────────────────────────────
      // Only the FK columns are selected — matching the TimetableVersionEntry
      // schema which stores FK-only snapshots (no denormalised display fields).
      const liveEntries = await tx.timetableEntry.findMany({
        where:  { sessionId },
        select: {
          entryId:          true,
          sectionId:        true,
          courseId:         true,
          facultyId:        true,
          roomId:           true,
          slotId:           true,
          entryType:        true,
          isOverride:       true,
          isManuallyEdited: true,
          durationMins:     true,
        },
        // No orderBy — snapshot correctness does not depend on insertion
        // order. TimetableVersionEntry rows are indexed by versionId and
        // entryId; no Phase 27 operation relies on their creation sequence.
      });

      // Guard: a published session should always have entries, but defend
      // against edge cases (e.g. a future session-reset phase).
      if (liveEntries.length === 0) {
        throw new VersionServiceError(
          `Session #${sessionId} has no timetable entries. Cannot create an empty snapshot.`,
          404,
        );
      }

      // ── 3. Compute next versionNumber ──────────────────────────────────────
      // Optimistic concurrency: two concurrent transactions may both read the
      // same MAX under MySQL's REPEATABLE READ isolation. The unique constraint
      // uq_tv_term_version is the enforcement gate — only the first INSERT
      // succeeds; the second receives P2002, caught below as a 409.
      const agg = await tx.timetableVersion.aggregate({
        where:  { termId },
        _max:   { versionNumber: true },
      });
      const nextVersionNumber = (agg._max.versionNumber ?? 0) + 1;

      // ── 4. Create TimetableVersion row ─────────────────────────────────────
      const version = await tx.timetableVersion.create({
        data: {
          termId,
          sessionId,
          versionNumber: nextVersionNumber,
          label:         label.trim(),
          description:   description?.trim() ?? null,
          createdBy,
          entryCount:    liveEntries.length,
        },
        select: {
          versionId:     true,
          versionNumber: true,
          label:         true,
          description:   true,
          termId:        true,
          sessionId:     true,
          createdBy:     true,
          createdAt:     true,
          entryCount:    true,
        },
      });

      // ── 5. Bulk-insert TimetableVersionEntry rows ──────────────────────────
      // createMany generates a single multi-value INSERT statement in MySQL,
      // keeping the snapshot atomic with the version header row above.
      // skipDuplicates is false (the default) — any duplicate would be a bug
      // and must surface as an error, not be silently ignored.
      await tx.timetableVersionEntry.createMany({
        data: (liveEntries as EntrySnapshot[]).map((e) => ({
          versionId:       version.versionId,
          entryId:         e.entryId,
          sectionId:       e.sectionId,
          courseId:        e.courseId,
          facultyId:       e.facultyId,
          roomId:          e.roomId,
          slotId:          e.slotId,
          entryType:       e.entryType,
          isOverride:      e.isOverride,
          isManuallyEdited: e.isManuallyEdited,
          durationMins:    e.durationMins,
        })),
      });

      return version;
    }); // end $transaction

    // Best-effort audit write — after the primary transaction commits.
    await writeAuditLog({
      entityType:  'timetable_version',
      entityId:    result.versionId,
      action:      'version_created',
      performedBy: createdBy,
      termId:      result.termId,
      sessionId:   result.sessionId,
      metadata:    {
        versionNumber: result.versionNumber,
        label:         result.label,
        entryCount:    result.entryCount,
      },
    });

    return result;

  } catch (err: unknown) {
    // Re-throw VersionServiceErrors thrown from inside the transaction callback
    // (e.g. the empty-entries guard above). Prisma wraps these in a
    // PrismaClientUnknownRequestError — detect and unwrap.
    if (err instanceof VersionServiceError) {
      throw err;
    }

    // P2002: unique constraint violation on uq_tv_term_version.
    // Two concurrent save-version calls for the same term raced and this
    // one lost. The caller should surface a 409 to the admin.
    if (isPrismaKnownError(err) && err.code === 'P2002') {
      throw new VersionServiceError(
        'A version for this term was created concurrently. Please try again.',
        409,
      );
    }

    // P2003: foreign key failure on fk_tv_created_by.
    // The admin's account was deleted between their login and this call.
    if (isPrismaKnownError(err) && err.code === 'P2003') {
      throw new VersionServiceError(
        'The requesting user account no longer exists. Please sign out and sign in again.',
        409,
      );
    }

    // Unknown database error — log and surface as 500.
    console.error('[versionService.createVersion] unexpected error:', err);
    throw new VersionServiceError(
      'Failed to create timetable version due to an unexpected error.',
      500,
    );
  }
}