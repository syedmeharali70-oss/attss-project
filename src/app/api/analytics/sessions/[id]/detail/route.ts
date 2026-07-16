/**
 * src/app/api/analytics/sessions/[id]/detail/route.ts
 *
 * GET /api/analytics/sessions/[id]/detail
 *
 * Returns supplementary detail for the SessionDetailDrawer (Phase 24C).
 * The bulk of session metrics already exist on the AnalyticsSession row from
 * the main endpoint; this endpoint adds the two pieces that are not included
 * there:
 *
 *   manualEditCount  — count of ManualEditHistory rows for entries in this
 *                      session (via ManualEditHistory → TimetableEntry.sessionId)
 *
 *   topViolations    — top 5 constraint violation types for this session.
 *                      Published sessions → ConstraintViolationArchive
 *                      (post-publish snapshot; live table has been cleared).
 *                      Unpublished/completed sessions → ConstraintViolation
 *                      (live table; still populated until publish or reset).
 *
 * Both queries run in parallel. The convergence chart data is fetched
 * separately by the drawer from GET /api/timetable-staging?sessionId=X.
 *
 * Authorization: ADMIN only (covered by '/api/analytics' prefix in middleware).
 */

import { NextRequest, NextResponse } from 'next/server';
import { prisma }                    from '@/lib/prisma';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {

  // ── Auth guard ──────────────────────────────────────────────────────────────
  const rawUserId = request.headers.get('x-user-id');
  if (!rawUserId || isNaN(parseInt(rawUserId, 10))) {
    return NextResponse.json(
      { success: false, message: 'Authentication required' },
      { status: 401 },
    );
  }

  // ── Parse session ID ────────────────────────────────────────────────────────
  const { id } = await params;
  const sessionId = parseInt(id, 10);
  if (isNaN(sessionId) || sessionId <= 0) {
    return NextResponse.json(
      { success: false, message: 'Valid session ID required' },
      { status: 400 },
    );
  }

  try {
    // Verify the session exists and check its publish status.
    const session = await prisma.schedulingSession.findUnique({
      where:  { sessionId },
      select: {
        sessionId:        true,
        status:           true,
        publishedTimetable: { select: { publishId: true } },
      },
    });

    if (!session) {
      return NextResponse.json(
        { success: false, message: `Scheduling session #${sessionId} not found` },
        { status: 404 },
      );
    }

    const isPublished = session.publishedTimetable !== null;

    // ── Two parallel queries ──────────────────────────────────────────────────
    const [manualEditCount, violationRows] = await Promise.all([

      // Count manual edits via the relation join:
      // ManualEditHistory.entry.sessionId = this session.
      // ix_meh_entry on ManualEditHistory + ix_te_session on TimetableEntry
      // allow MySQL to evaluate this without a full table scan.
      prisma.manualEditHistory.count({
        where: { entry: { sessionId } },
      }),

      // Top 5 violation types for this session.
      // Route to the appropriate table based on publish status:
      //   Published   → ConstraintViolationArchive (live table cleared on publish)
      //   Unpublished → ConstraintViolation         (live table still populated)
      isPublished
        ? prisma.constraintViolationArchive.groupBy({
            by:      ['violationType', 'severity'],
            where:   { sessionId },
            _count:  { violationId: true },
            orderBy: [{ _count: { violationId: 'desc' } }, { violationType: 'asc' }],
            take:    5,
          })
        : prisma.constraintViolation.groupBy({
            by:      ['violationType', 'severity'],
            where:   { sessionId },
            _count:  { violationId: true },
            orderBy: [{ _count: { violationId: 'desc' } }, { violationType: 'asc' }],
            take:    5,
          }),
    ]);

    return NextResponse.json(
      {
        success: true,
        data: {
          sessionId,
          manualEditCount,
          topViolations: violationRows.map((v) => ({
            violationType: v.violationType,
            severity:      v.severity,
            count:         v._count.violationId,
          })),
        },
      },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );

  } catch (err: unknown) {
    console.error(`[GET /api/analytics/sessions/${sessionId}/detail] unexpected error:`, err);
    return NextResponse.json(
      { success: false, message: 'An unexpected error occurred. Please try again.' },
      { status: 500 },
    );
  }
}