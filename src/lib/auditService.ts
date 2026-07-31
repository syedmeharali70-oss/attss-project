/**
 * src/lib/auditService.ts
 *
 * Reusable audit log service for Phase 28.
 *
 * Architecture invariants (frozen Phase 28 design):
 *   - writeAuditLog() is always called AFTER the primary business
 *     transaction commits successfully. It NEVER receives a Prisma
 *     transaction client (tx) — it uses the root Prisma client directly.
 *   - Audit writes are best-effort: writeAuditLog() catches its own
 *     errors internally and never throws. A failed audit write must
 *     never affect the already-committed primary operation.
 *   - oldValue stores the changeSummary snapshot for entry-level
 *     operations (manual_edit, swap). null for all other actions.
 *   - newValue is reserved for future use; always null in Phase 28.
 *   - metadata carries action-specific context supplied by the caller.
 *     writeAuditLog() does not validate or interpret metadata shapes.
 *   - performedAt is set by the database DEFAULT (CURRENT_TIMESTAMP(3)).
 *     No application-side timestamp is needed.
 */

import { prisma }  from '@/lib/prisma';
import { Prisma }  from '@prisma/client';

// ── Domain string-literal unions ──────────────────────────────────────────────

/**
 * The type of domain entity affected by the audited operation.
 * Maps directly to the entity_type column values in audit_logs.
 *
 *   timetable_entry    — TimetableEntry row  (manual_edit, swap)
 *   scheduling_session — SchedulingSession row (session_run, clone)
 *   published_timetable — PublishedTimetable row (publish)
 *   timetable_version  — TimetableVersion row (rollback, version_created)
 */
export type AuditEntityType =
  | 'timetable_entry'
  | 'scheduling_session'
  | 'published_timetable'
  | 'timetable_version'
  | 'academic_term'
  | 'faculty_workload_policy';

/**
 * The action performed on the entity.
 * Maps directly to the action column values in audit_logs.
 */
export type AuditAction =
  | 'manual_edit'
  | 'swap'
  | 'rollback'
  | 'session_run'
  | 'session_dry_run'
  | 'publish'
  | 'clone'
  | 'version_created';

// ── Input type ────────────────────────────────────────────────────────────────

/**
 * Input accepted by writeAuditLog().
 *
 * oldValue / newValue / metadata accept any JSON-serialisable value or null.
 * Using Prisma.InputJsonValue | null lets callers pass plain objects directly
 * without casting — Prisma will serialise them to JSON on write.
 *
 * oldValue:
 *   manual_edit  → ManualEditHistory.changeSummary snapshot
 *                  e.g. { faculty: { previous: 5, new: 7 } }
 *   swap         → combined snapshot of both entries
 *                  e.g. { entryIdA: { prev fields }, entryIdB: { prev fields } }
 *   all others   → null
 *
 * newValue:
 *   Always null in Phase 28. Reserved for future use.
 *
 * metadata:
 *   Action-specific context supplied by the caller. Shape is not validated
 *   here — see the Phase 28 architecture document for per-action shapes.
 */
export interface AuditLogInput {
  entityType:  AuditEntityType;
  entityId:    number;
  action:      AuditAction;
  performedBy: number;
  termId?:     number | null;
  sessionId?:  number | null;
  oldValue?:   Prisma.InputJsonValue | null;
  newValue?:   Prisma.InputJsonValue | null;
  metadata?:   Prisma.InputJsonValue | null;
}

// ── Service function ──────────────────────────────────────────────────────────

/**
 * writeAuditLog
 *
 * Writes one row to the audit_logs table using the root Prisma client.
 *
 * This function is best-effort:
 *   - It catches all errors internally.
 *   - It never throws.
 *   - A failed audit write is logged to stderr but does not propagate.
 *
 * Call site pattern:
 *   const result = await prisma.$transaction(async (tx) => { ... });
 *   await writeAuditLog({ entityType, entityId, action, performedBy, ... });
 *
 * The await is intentional — it ensures the audit write completes (or fails
 * gracefully) before the response is returned, without blocking the
 * primary operation's success.
 */
export async function writeAuditLog(input: AuditLogInput): Promise<void> {
  const {
    entityType,
    entityId,
    action,
    performedBy,
    termId    = null,
    sessionId = null,
    oldValue  = null,
    newValue  = null,
    metadata  = null,
  } = input;

  try {
    await prisma.auditLog.create({
      data: {
        entityType,
        entityId,
        action,
        performedBy,
        termId,
        sessionId,
        // Prisma 6 tightened the type for nullable Json? fields on create():
        // plain null is not assignable to NullableJsonNullValueInput.
        // Prisma.DbNull is the correct sentinel for writing NULL to a Json?
        // column, matching the pattern used in timetable_entry_edit_route.ts.
        oldValue:  oldValue  ?? Prisma.DbNull,
        newValue:  newValue  ?? Prisma.DbNull,
        metadata:  metadata  ?? Prisma.DbNull,
      },
    });
  } catch (error: unknown) {
    // Audit failure must never affect the caller. Log to stderr for
    // operational visibility (monitoring / log aggregation), then return.
    console.error(
      '[auditService.writeAuditLog] failed to write audit log row:',
      {
        entityType,
        entityId,
        action,
        performedBy,
        termId,
        sessionId,
        message: error instanceof Error ? error.message : String(error),
        error,
      },
    );
  }
}