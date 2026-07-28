/**
 * src/app/api/scheduling-sessions/[id]/validate/route.ts
 *
 * POST /api/scheduling-sessions/[id]/validate
 *
 * Milestone 5 (Planning redesign): standalone, read-only endpoint wrapping
 * validateSessionForRun(). Never modifies data, never calls the assignment
 * generator. If a session has zero assignments, the report will contain a
 * blocking "required assignments are missing" issue rather than silently
 * generating them — generating is a separate, explicit action
 * (POST .../generate-assignments), never something /validate does on its
 * own.
 */

import { NextRequest, NextResponse } from 'next/server';
import { validateSessionForRun }     from '@/lib/scheduler/planning/preRunValidator';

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

  try {
    const report = await validateSessionForRun(sessionId);
    return NextResponse.json({ success: true, data: report });
  } catch (error) {
    // validateSessionForRun() is designed to never throw — this catch is
    // a defensive backstop only (e.g. a genuine DB outage), not part of
    // the validator's normal contract.
    console.error('POST /api/scheduling-sessions/[id]/validate error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to validate session.' },
      { status: 500 },
    );
  }
}