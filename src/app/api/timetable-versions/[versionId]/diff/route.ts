/**
 * src/app/api/timetable-versions/[versionId]/diff/route.ts
 *
 * GET /api/timetable-versions/[versionId]/diff?compareWith=[versionId]
 *
 * Returns a structured diff between two TimetableVersion snapshots.
 * The response groups entries into three buckets:
 *   - onlyInA:  entries in versionId but not in compareWith
 *   - onlyInB:  entries in compareWith but not in versionId
 *   - changed:  entries in both with different faculty, room, or slot
 *
 * Authorization: ADMIN only.
 *   Covered by the '/api/timetable-versions': ['ADMIN'] prefix registered
 *   in middleware.ts during Milestone 27C. No new middleware entry required.
 *
 * Business logic:
 *   Delegated entirely to diffVersions() in src/lib/diffService.ts.
 *   This route is responsible only for:
 *     1. Parsing the versionId URL segment (version A).
 *     2. Parsing the compareWith query parameter (version B).
 *     3. Extracting the authenticated userId (for auth guard only — diff
 *        is read-only so no createdBy is written).
 *     4. Calling diffVersions() with the two IDs.
 *     5. Mapping VersionServiceError status codes to HTTP responses.
 *     6. Returning a consistent JSON envelope.
 */

import { NextRequest, NextResponse }    from 'next/server';
import { VersionServiceError }          from '@/lib/versionService';
import { diffVersions }                 from '@/lib/diffService';

// ── GET /api/timetable-versions/[versionId]/diff ──────────────────────────────

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ versionId: string }> },
): Promise<NextResponse> {

  // ── 1. Parse versionId URL segment (version A) ──────────────────────────────
  const { versionId: rawVersionId } = await params;
  const versionIdA = parseInt(rawVersionId, 10);
  if (isNaN(versionIdA) || versionIdA <= 0) {
    return NextResponse.json(
      { success: false, message: 'versionId must be a positive integer' },
      { status: 400 },
    );
  }

  // ── 2. Parse compareWith query parameter (version B) ────────────────────────
  const { searchParams } = new URL(request.url);
  const rawCompareWith   = searchParams.get('compareWith');
  if (!rawCompareWith) {
    return NextResponse.json(
      { success: false, message: '`compareWith` query parameter is required' },
      { status: 400 },
    );
  }
  const versionIdB = parseInt(rawCompareWith, 10);
  if (isNaN(versionIdB) || versionIdB <= 0) {
    return NextResponse.json(
      { success: false, message: '`compareWith` must be a positive integer' },
      { status: 400 },
    );
  }

  // ── 3. Auth guard ────────────────────────────────────────────────────────────
  // Middleware enforces ADMIN role via the /api/timetable-versions prefix.
  // The x-user-id header is verified here to ensure the request reached this
  // handler through the middleware (not bypassed by misconfiguration).
  const rawUserId = request.headers.get('x-user-id');
  if (!rawUserId || isNaN(parseInt(rawUserId, 10))) {
    return NextResponse.json(
      { success: false, message: 'Authentication required' },
      { status: 401 },
    );
  }

  // ── 4. Compute diff ──────────────────────────────────────────────────────────
  try {
    const result = await diffVersions(versionIdA, versionIdB);

    return NextResponse.json({
      success: true,
      data: {
        versionA:       result.versionA,
        versionB:       result.versionB,
        onlyInA:        result.onlyInA,
        onlyInB:        result.onlyInB,
        changed:        result.changed,
        unchangedCount: result.unchangedCount,
        summary: {
          onlyInACount:   result.onlyInA.length,
          onlyInBCount:   result.onlyInB.length,
          changedCount:   result.changed.length,
          unchangedCount: result.unchangedCount,
        },
      },
    });

  } catch (err: unknown) {
    if (err instanceof VersionServiceError) {
      return NextResponse.json(
        { success: false, message: err.message },
        { status: err.statusCode },
      );
    }

    console.error('[GET /api/timetable-versions/[versionId]/diff] unexpected error:', err);
    return NextResponse.json(
      { success: false, message: 'An unexpected error occurred. Please try again.' },
      { status: 500 },
    );
  }
}