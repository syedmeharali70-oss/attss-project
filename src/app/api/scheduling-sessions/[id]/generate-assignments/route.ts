/**
 * src/app/api/scheduling-sessions/[id]/generate-assignments/route.ts
 *
 * POST /api/scheduling-sessions/[id]/generate-assignments
 *
 * Milestone 4 (Planning redesign): standalone endpoint wrapping
 * generateMissingAssignments(). Idempotent — safe to call on a brand-new
 * session (populates everything), a session that already has all its
 * assignments (no-op, 0 created), or a session mid-term after a new
 * section was added (only the new section's rows are inserted).
 *
 * This is also what the Run endpoint calls internally (Milestone 6) when
 * a session has zero assignments — there is no separate "Regenerate"
 * concept. One function, callable explicitly here for an admin who wants
 * to review before running, or implicitly from Run for an admin who just
 * wants results.
 *
 * Never modifies or deletes an existing SectionCourseAssignment row,
 * regardless of that row's source — see assignmentGenerator.ts for the
 * full idempotency contract.
 */

import { NextRequest, NextResponse } from 'next/server';
import { prisma }                    from '@/lib/prisma';
import {
  generateMissingAssignments,
  AssignmentGenerationError,
}                                     from '@/lib/scheduler/planning/assignmentGenerator';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const { id } = await params;

  // ── Extract authenticated userId ────────────────────────────────────────────
  const rawUserId = request.headers.get('x-user-id');
  const userId    = rawUserId ? parseInt(rawUserId, 10) : NaN;
  if (!rawUserId || isNaN(userId)) {
    return NextResponse.json(
      { success: false, message: 'Authentication required' },
      { status: 401 },
    );
  }

  // ── Parse session ID ───────────────────────────────────────────────────────
  const raw = parseInt(id, 10);
  if (isNaN(raw) || raw <= 0) {
    return NextResponse.json(
      { success: false, message: 'Valid session ID required' },
      { status: 400 },
    );
  }
  const sessionId = raw;

  // ── Confirm the session exists before doing any work ────────────────────────
  // generateMissingAssignments() also checks this and throws, but checking
  // here first lets us return a clean 404 rather than a 500-mapped error.
  const session = await prisma.schedulingSession.findUnique({
    where:  { sessionId },
    select: { sessionId: true, status: true },
  });
  if (!session) {
    return NextResponse.json(
      { success: false, message: `Scheduling session #${sessionId} not found` },
      { status: 404 },
    );
  }

  // ── Refuse on sessions that are actively running or already published ───────
  // Generating assignments mid-GA-run or after publication would be
  // meaningless — the session's assignment set should be stable before a
  // run starts and is a historical record once published.
  if (session.status === 'running') {
    return NextResponse.json(
      { success: false, message: 'Cannot generate assignments while the session is running.' },
      { status: 409 },
    );
  }
  if (session.status === 'published') {
    return NextResponse.json(
      { success: false, message: 'Cannot generate assignments for a published session.' },
      { status: 409 },
    );
  }

  try {
    const result = await generateMissingAssignments(sessionId);
    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    if (error instanceof AssignmentGenerationError) {
      return NextResponse.json(
        { success: false, message: error.message },
        { status: 404 },
      );
    }
    console.error('POST /api/scheduling-sessions/[id]/generate-assignments error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to generate assignments.' },
      { status: 500 },
    );
  }
}