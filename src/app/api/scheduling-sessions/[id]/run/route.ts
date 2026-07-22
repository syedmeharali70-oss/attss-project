/**
 * src/app/api/scheduling-sessions/[id]/run/route.ts
 *
 * POST /api/scheduling-sessions/[id]/run
 *
 * Triggers the timetable generator for a scheduling session.
 * Only sessions in 'pending' or 'failed' status may be run.
 *
 * Lifecycle:
 *   1. Parse and validate the session ID from the URL.
 *   2. Atomic concurrency guard: patch status → 'running' only if currently
 *      pending or failed. If another run is already in progress (status
 *      already 'running'), return 409.
 *   3. Load all scheduler data (loader.ts).
 *   4. Run the genetic algorithm (engine.ts).
 *   5. Persist results (writer.ts).
 *   6. Return a summary response.
 *
 * Error handling:
 *   - SchedulerInputError (bad/unsolvable input data): status → 'failed', 422
 *   - Any other error (DB unavailable, engine crash): status → 'failed', 500
 *   - The status patch to 'failed' is a best-effort operation: if the DB is
 *     unavailable, the session may remain stuck in 'running'. Administrators
 *     can recover stale 'running' sessions via the PUT /scheduling-sessions endpoint
 *     (running → pending reset is supported for crash recovery).
 *
 * Concurrency:
 *   The concurrency guard uses updateMany with a status filter condition.
 *   updateMany returns the count of rows updated; if count === 0, another
 *   request already claimed the session and we return 409. This is atomic
 *   at the MySQL row level without requiring a separate SELECT + UPDATE.
 */

import { NextRequest, NextResponse } from 'next/server';
import { prisma }                    from '@/lib/prisma';
import { writeAuditLog }             from '@/lib/auditService';
import { loadSchedulerData }         from '@/lib/scheduler/loader';
import { runGA }                     from '@/lib/scheduler/engine';
import { writeResults }              from '@/lib/scheduler/writer';
import { SchedulerInputError }       from '@/lib/scheduler/types';
import { createRateLimiter }         from '@/lib/rate-limiter-util';

// ── GA run rate limiter ──────────────────────────────────────────────────────
// Limits each admin user to 5 scheduler runs per 60 seconds.
const checkRunRateLimit = createRateLimiter({ windowSecs: 60, maxRequests: 5 });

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

  // ── Rate limit: 5 runs per 60 s per admin user ────────────────────────────
  if (!checkRunRateLimit(`run:${userId}`)) {
    return NextResponse.json(
      { success: false, message: 'Too many scheduler runs. Please wait before trying again.' },
      { status: 429 },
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

  // ── Concurrency guard ──────────────────────────────────────────────────────
  // Atomically claim the session by patching status to 'running'.
  // Only succeeds if the session is currently 'pending' or 'failed'.
  // If count === 0, the session is in a state that cannot be started
  // (already running, completed, or published).
  const claimed = await prisma.schedulingSession.updateMany({
    where: {
      sessionId,
      status: { in: ['pending', 'failed'] },
    },
    data: {
      status:    'running',
      startedAt: new Date(),
    },
  });

  if (claimed.count === 0) {
    // Determine whether the session exists at all for a better error message.
    const session = await prisma.schedulingSession.findUnique({
      where:  { sessionId },
      select: { status: true },
    });

    if (!session) {
      return NextResponse.json(
        { success: false, message: `Scheduling session #${sessionId} not found` },
        { status: 404 },
      );
    }

    return NextResponse.json(
      {
        success: false,
        message: `Session #${sessionId} cannot be run in its current status ('${session.status}'). ` +
                 `Only 'pending' or 'failed' sessions can be started.`,
      },
      { status: 409 },
    );
  }

  // ── Generator pipeline ─────────────────────────────────────────────────────
  try {
    const input        = await loadSchedulerData(sessionId);
    const engineResult = runGA(input);
    await writeResults(input, engineResult);

    // Build the response from known values rather than re-reading from the DB.
    // This eliminates one round-trip and avoids a failure window between the
    // successful writeResults() commit and a subsequent findUnique call.
    const { bestFitness, generationCount } = engineResult;

    // Best-effort audit write — after the scheduler pipeline completes.
    // This is naturally outside any $transaction (the scheduler doesn't use one).
    await writeAuditLog({
      entityType:  'scheduling_session',
      entityId:    sessionId,
      action:      'session_run',
      performedBy: userId,
      termId:      input.termId,
      sessionId,
      metadata:    {
        fitnessScore:    bestFitness.score,
        hardViolations:  bestFitness.hardViolations,
        softViolations:  bestFitness.softViolations,
        generationCount,
      },
    });

    return NextResponse.json({
      success: true,
      message: bestFitness.hardViolations === 0
        ? 'Timetable generated successfully with no hard constraint violations.'
        : `Timetable generated with ${bestFitness.hardViolations} hard violation(s). ` +
          `Review the constraint violations for details.`,
      data: {
        sessionId,
        status:          'completed',
        fitnessScore:    bestFitness.score,
        hardViolations:  bestFitness.hardViolations,
        softViolations:  bestFitness.softViolations,
        generationCount,
      },
    });

  } catch (err: unknown) {
    // ── Error recovery ───────────────────────────────────────────────────────
    // Best-effort status patch: if this fails (DB unavailable), the session
    // remains stuck in 'running'. Administrators recover via PUT (running→pending).
    const isInputError = err instanceof SchedulerInputError;

    await prisma.schedulingSession.updateMany({
      where: { sessionId, status: 'running' },
      data:  { status: 'failed', finishedAt: new Date() },
    }).catch((patchErr) => {
      console.error(`[Scheduler] Failed to patch session #${sessionId} to 'failed':`, patchErr);
    });

    if (isInputError) {
      return NextResponse.json(
        {
          success: false,
          message: `Scheduler input error: ${(err as SchedulerInputError).message}`,
        },
        { status: 422 },
      );
    }

    console.error(`[Scheduler] Session #${sessionId} failed with unexpected error:`, err);
    return NextResponse.json(
      { success: false, message: 'Timetable generation failed due to an internal error.' },
      { status: 500 },
    );
  }
}