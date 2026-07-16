/**
 * src/app/api/audit-log/route.ts
 *
 * GET /api/audit-log
 *
 * Returns a paginated, filterable list of audit log entries.
 *
 * Authorization: ADMIN only.
 *   Enforced by '/api/audit-log': ['ADMIN'] in middleware.ts.
 *   The x-user-id header guard below is a secondary defence-in-depth check.
 *
 * Supported query parameters (all optional):
 *   termId      — filter by academic term
 *   sessionId   — filter by scheduling session
 *   entityType  — one of: timetable_entry | scheduling_session |
 *                          published_timetable | timetable_version
 *   action      — one of: manual_edit | swap | rollback | session_run |
 *                          publish | clone | version_created
 *   performedBy — filter by userId of the admin who performed the action
 *   from        — ISO 8601 datetime lower bound on performedAt (inclusive)
 *   to          — ISO 8601 datetime upper bound on performedAt (inclusive)
 *   page        — page number, 1-based (default: 1)
 *   pageSize    — results per page, 1–200 (default: 50)
 *
 * Response shape:
 *   {
 *     success: true,
 *     data: {
 *       items:      AuditLogRow[],
 *       total:      number,   // total matching rows (for client pagination)
 *       page:       number,
 *       pageSize:   number,
 *       totalPages: number,
 *     }
 *   }
 */

import { NextRequest, NextResponse }          from 'next/server';
import { prisma }                             from '@/lib/prisma';
import { auditLogQuerySchema, formatZodErrors } from '@/lib/validation';

export async function GET(request: NextRequest): Promise<NextResponse> {

  // ── Auth guard ────────────────────────────────────────────────────────────
  const rawUserId = request.headers.get('x-user-id');
  if (!rawUserId || isNaN(parseInt(rawUserId, 10))) {
    return NextResponse.json(
      { success: false, message: 'Authentication required' },
      { status: 401 },
    );
  }

  // ── Parse and validate query parameters ───────────────────────────────────
  const { searchParams } = new URL(request.url);

  // Convert URLSearchParams to a plain object for Zod parsing.
  // z.coerce handles string → number conversion for numeric fields.
  const rawQuery: Record<string, string> = {};
  for (const [key, value] of searchParams.entries()) {
    rawQuery[key] = value;
  }

  const parsed = auditLogQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        message: 'Invalid query parameters',
        errors:  formatZodErrors(parsed.error),
      },
      { status: 400 },
    );
  }

  const {
    termId,
    sessionId,
    entityType,
    action,
    performedBy,
    from,
    to,
    page,
    pageSize,
  } = parsed.data;

  // ── Build Prisma where clause ─────────────────────────────────────────────
  const where = {
    ...(termId      !== undefined && { termId      }),
    ...(sessionId   !== undefined && { sessionId   }),
    ...(entityType  !== undefined && { entityType  }),
    ...(action      !== undefined && { action      }),
    ...(performedBy !== undefined && { performedBy }),
    ...(from !== undefined || to !== undefined
      ? {
          performedAt: {
            ...(from !== undefined && { gte: new Date(from) }),
            ...(to   !== undefined && { lte: new Date(to)   }),
          },
        }
      : {}),
  };

  try {
    // Run count and data queries in parallel for efficiency.
    const [total, rows] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        orderBy: { performedAt: 'desc' },
        skip:    (page - 1) * pageSize,
        take:    pageSize,
        select: {
          logId:       true,
          entityType:  true,
          entityId:    true,
          action:      true,
          performedAt: true,
          termId:      true,
          sessionId:   true,
          oldValue:    true,
          newValue:    true,
          metadata:    true,
          // Join the performing user for display name.
          performedByUser: {
            select: { userId: true, name: true },
          },
        },
      }),
    ]);

    // Reshape rows: surface the joined user inline and drop the nested object.
    const items = rows.map((row) => ({
      logId:       row.logId,
      entityType:  row.entityType,
      entityId:    row.entityId,
      action:      row.action,
      performedAt: row.performedAt.toISOString(),
      termId:      row.termId,
      sessionId:   row.sessionId,
      oldValue:    row.oldValue,
      newValue:    row.newValue,
      metadata:    row.metadata,
      performedBy: {
        userId: row.performedByUser.userId,
        name:   row.performedByUser.name,
      },
    }));

    return NextResponse.json({
      success: true,
      data: {
        items,
        total,
        page,
        pageSize,
        totalPages: Math.ceil(total / pageSize),
      },
    });

  } catch (err: unknown) {
    console.error('[GET /api/audit-log] unexpected error:', err);
    return NextResponse.json(
      { success: false, message: 'An unexpected error occurred. Please try again.' },
      { status: 500 },
    );
  }
}