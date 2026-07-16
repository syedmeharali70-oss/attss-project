/**
 * src/app/api/timetable-versions/[versionId]/rollback/route.ts
 *
 * POST /api/timetable-versions/[versionId]/rollback
 *
 * Restores the live timetable to the state recorded in a named version
 * snapshot. Always creates a NEW immutable version — never reactivates
 * the source version.
 *
 * Authorization: ADMIN only.
 *   Enforced by the '/api/timetable-versions': ['ADMIN'] entry already
 *   registered in src/middleware.ts routeAccess (added in Milestone 27C).
 *   No additional middleware entry is needed — the prefix match covers
 *   /api/timetable-versions/[versionId]/rollback.
 *
 * Business logic:
 *   Delegated entirely to rollbackToVersion() in src/lib/rollbackService.ts.
 *   This route is responsible only for:
 *     1. Parsing the versionId URL segment.
 *     2. Extracting the authenticated userId from the x-user-id header.
 *     3. Parsing and validating the optional request body.
 *     4. Calling rollbackToVersion() with the validated input.
 *     5. Mapping VersionServiceError status codes to HTTP responses.
 *     6. Returning a consistent JSON envelope.
 */

import { NextRequest, NextResponse }                          from 'next/server';
import { rollbackVersionSchema, formatZodErrors }             from '@/lib/validation';
import { rollbackToVersion, type CyclicConflictEntry }        from '@/lib/rollbackService';
import { VersionServiceError }                                from '@/lib/versionService';

// ── POST /api/timetable-versions/[versionId]/rollback ─────────────────────────

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ versionId: string }> },
): Promise<NextResponse> {
  // ── 1. Parse versionId URL segment ──────────────────────────────────────────
  const { versionId: rawVersionId } = await params;
  const versionId = parseInt(rawVersionId, 10);
  if (isNaN(versionId) || versionId <= 0) {
    return NextResponse.json(
      { success: false, message: 'versionId must be a positive integer' },
      { status: 400 },
    );
  }

  // ── 2. Extract authenticated userId ─────────────────────────────────────────
  const rawUserId    = request.headers.get('x-user-id');
  const executedBy   = rawUserId ? parseInt(rawUserId, 10) : NaN;
  if (!rawUserId || isNaN(executedBy)) {
    return NextResponse.json(
      { success: false, message: 'Authentication required' },
      { status: 401 },
    );
  }

  // ── 3. Parse optional request body ──────────────────────────────────────────
  // Body is optional — reason may be omitted entirely.
  let rawBody: unknown = {};
  const contentType = request.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, message: 'Request body must be valid JSON' },
        { status: 400 },
      );
    }
  }

  const parsed = rollbackVersionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        message: 'Validation failed',
        errors:  formatZodErrors(parsed.error),
      },
      { status: 400 },
    );
  }

  const { reason } = parsed.data;

  // ── 4. Execute rollback ──────────────────────────────────────────────────────
  try {
    const rollback = await rollbackToVersion({ versionId, executedBy, reason });

    return NextResponse.json(
      {
        success: true,
        message:
          `Timetable restored to V${rollback.sourceVersionNumber} ` +
          `("${rollback.sourceLabel}"). ` +
          `Saved as V${rollback.newVersion.versionNumber}. ` +
          `${rollback.entriesChanged} entr${rollback.entriesChanged === 1 ? 'y' : 'ies'} updated.`,
        data: {
          newVersion: {
            versionId:     rollback.newVersion.versionId,
            versionNumber: rollback.newVersion.versionNumber,
            label:         rollback.newVersion.label,
            description:   rollback.newVersion.description,
            termId:        rollback.newVersion.termId,
            sessionId:     rollback.newVersion.sessionId,
            createdBy:     rollback.newVersion.createdBy,
            createdAt:     rollback.newVersion.createdAt.toISOString(),
            entryCount:    rollback.newVersion.entryCount,
          },
          entriesChanged:      rollback.entriesChanged,
          sourceVersionNumber: rollback.sourceVersionNumber,
          sourceLabel:         rollback.sourceLabel,
        },
      },
      { status: 200 },
    );

  } catch (err: unknown) {
    if (err instanceof VersionServiceError) {
      // If the error carries a conflicts payload (cyclic assignment conflict),
      // include it in the response so the client can display the affected
      // entries and their intended target values to the admin.
      const conflicts =
        (err as VersionServiceError & { conflicts?: CyclicConflictEntry[] })
          .conflicts;
      return NextResponse.json(
        {
          success:   false,
          message:   err.message,
          ...(conflicts ? { conflicts } : {}),
        },
        { status: err.statusCode },
      );
    }

    console.error('[POST /api/timetable-versions/[versionId]/rollback] unexpected error:', err);
    return NextResponse.json(
      { success: false, message: 'An unexpected error occurred. Please try again.' },
      { status: 500 },
    );
  }
}