/**
 * src/app/api/scheduling-sessions/[id]/run/route.ts
 *
 * POST /api/scheduling-sessions/[id]/run
 * POST /api/scheduling-sessions/[id]/run?dryRun=true
 *
 * Triggers the timetable generator for a scheduling session.
 * Only sessions in 'pending' or 'failed' status may be run.
 *
 * ── Milestone 6 (Planning redesign) ─────────────────────────────────────────
 * Before loading scheduler data, this endpoint calls planSession()
 * (planningOrchestrator.ts), which generates any missing
 * SectionCourseAssignment rows and then validates the session's
 * readiness. This is what makes Run fully automatic for a session with
 * zero pre-existing assignments — an admin no longer has to create them
 * by hand first. If validation finds any BLOCKING issue, the GA never
 * starts; the full PlanningReport is returned so the admin knows exactly
 * what to fix. Warnings never block a run, on the first attempt or the
 * fifth — only blocking issues do.
 *
 * ?dryRun=true runs planSession() in dry-run mode — validation only,
 * generation is never called — and returns the report WITHOUT ever
 * calling the loader/engine/writer. No LASTING database mutations occur:
 * the only write is the transient claim/release of the session's own
 * status (pending/failed → running → restored), and that release always
 * restores the exact prior status, startedAt, and finishedAt before the
 * response is returned — see "Post-review fixes" below.
 *
 * ── Post-review fixes (applied after a critical review of the original
 *    Milestone 6 integration) ────────────────────────────────────────────────
 *   1. Dry run is now truly non-destructive: planSession() is called with
 *      { dryRun: true }, which skips generateMissingAssignments() entirely
 *      — previously it always ran, silently inserting real
 *      SectionCourseAssignment rows on a "dry" run. assignmentGenerator.ts
 *      itself was not touched; the skip is a sequencing decision in
 *      planningOrchestrator.ts.
 *   2. Dry-run release now restores the session's exact prior startedAt
 *      and finishedAt, not just status. Previously startedAt was hardcoded
 *      to null and finishedAt was silently left untouched, which could
 *      erase real history (startedAt) or leave the row internally
 *      inconsistent (a 'failed' status with a finishedAt timestamp but no
 *      startedAt). Both are now captured before the claim and restored
 *      exactly, never fabricated.
 *   3. GA timing no longer silently includes loader time. Previously
 *      "gaExecutionMs" was measured from before loadSchedulerData() to
 *      after runGA(), conflating two different phases under one
 *      misleading name. Split into loaderMs and gaExecutionMs.
 *
 * Lifecycle (real run):
 *   1. Parse and validate the session ID from the URL.
 *   2. Atomic concurrency guard: patch status → 'running' only if
 *      currently pending or failed. If another run is already in
 *      progress, return 409.
 *   3. Plan the session (generate missing assignments, then validate).
 *      If blocking issues exist: patch status → 'failed', return 422
 *      with the full PlanningReport. GA never starts.
 *   4. Load all scheduler data (loader.ts).
 *   5. Run the genetic algorithm (engine.ts).
 *   6. Persist results (writer.ts).
 *   7. Return a summary response, including planning/loader/GA/writer
 *      timings and a lightweight planning summary in the audit log entry.
 *
 * Lifecycle (dry run):
 *   1–3 as above, except step 3 only validates (generation is skipped),
 *   and on ANY outcome (blocking issues or not) the claim is released
 *   back to the session's exact prior state instead of proceeding to
 *   step 4 or being patched to 'failed'. No timetable is generated, no
 *   assignments are generated. An audit log entry is still written
 *   (action: 'session_dry_run') so there's a durable record that the
 *   session was previewed.
 *
 * Error handling:
 *   - Blocking PlanningReport issues (bad/incomplete data): status →
 *     'failed' (real run) or released to prior state (dry run), 422.
 *   - SchedulerInputError (bad/unsolvable input data, caught downstream
 *     of planning — e.g. the loader's own fail-fast checks): status →
 *     'failed', 422. Kept as a second line of defense — see loader.ts's
 *     own header comment for why its throws stayed even after the
 *     validator was introduced.
 *   - Any other error (DB unavailable, engine crash): status → 'failed', 500.
 *   - The status patch to 'failed' is a best-effort operation: if the DB is
 *     unavailable, the session may remain stuck in 'running'. The PUT
 *     /scheduling-sessions endpoint only permits a 'failed' → 'pending'
 *     transition — it does not support resetting a 'running' session, so a
 *     session stuck in 'running' this way currently has no built-in
 *     recovery path via the API.
 *
 * Concurrency:
 *   The concurrency guard attempts the CAS claim against 'pending' first,
 *   then 'failed' if that didn't match — whichever one succeeds tells us
 *   the session's exact prior status, atomically, with no separate read
 *   before the write deciding the claim's outcome (a plain SELECT-then-CAS
 *   would have a race window where the read could go stale before the
 *   claim executes). This CAS mechanism is unchanged from the original
 *   Milestone 6 implementation. For dry runs only, an additional read of
 *   startedAt/finishedAt happens BEFORE the claim attempts — used solely
 *   to know what to restore on release, never to decide whether the claim
 *   itself succeeds. If neither claim attempt succeeds, the session is in
 *   a state that cannot be started (already running, completed, or
 *   published) — 409.
 */

import { NextRequest, NextResponse } from 'next/server';
import { prisma }                    from '@/lib/prisma';
import { writeAuditLog }             from '@/lib/auditService';
import { loadSchedulerData }         from '@/lib/scheduler/loader';
import { runGA }                     from '@/lib/scheduler/engine';
import { writeResults }              from '@/lib/scheduler/writer';
import { SchedulerInputError }       from '@/lib/scheduler/types';
import { createRateLimiter }         from '@/lib/rate-limiter-util';
import { planSession }               from '@/lib/scheduler/planning/planningOrchestrator';

// ── GA run rate limiter ──────────────────────────────────────────────────────
// Limits each admin user to 5 scheduler runs per 60 seconds. Applies to
// dry runs too — planning still does real DB reads (and, for a real run,
// writes) and shouldn't be exempt from the same abuse protection.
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

  // ── Dry-run flag ─────────────────────────────────────────────────────────
  const isDryRun = new URL(request.url).searchParams.get('dryRun') === 'true';

  // ── Fix 2: capture prior timestamps for exact dry-run restoration ────────
  // Only needed for dry runs — a real run never restores anything, so
  // this avoids an extra round-trip on the common (non-dry-run) path.
  // This read does NOT decide whether the claim below succeeds — that is
  // still governed entirely by the two atomic updateMany attempts, exactly
  // as before. It only captures what to restore startedAt/finishedAt to,
  // if this dry run goes on to successfully claim the session.
  let priorTimestamps: { startedAt: Date | null; finishedAt: Date | null } | null = null;
  if (isDryRun) {
    const before = await prisma.schedulingSession.findUnique({
      where:  { sessionId },
      select: { startedAt: true, finishedAt: true },
    });
    if (!before) {
      return NextResponse.json(
        { success: false, message: `Scheduling session #${sessionId} not found` },
        { status: 404 },
      );
    }
    priorTimestamps = before;
  }

  // ── Concurrency guard (unchanged from the original Milestone 6 CAS) ────────
  // Atomically claim the session by patching status to 'running'. Tries
  // 'pending' first, then 'failed' — whichever updateMany actually
  // matches (count === 1) tells us the session's exact prior status,
  // with no separate read-then-write race. If neither matches, the
  // session cannot be started from its current state.
  let priorStatus: 'pending' | 'failed' | null = null;

  const claimedFromPending = await prisma.schedulingSession.updateMany({
    where: { sessionId, status: 'pending' },
    data:  { status: 'running', startedAt: new Date() },
  });
  if (claimedFromPending.count === 1) {
    priorStatus = 'pending';
  } else {
    const claimedFromFailed = await prisma.schedulingSession.updateMany({
      where: { sessionId, status: 'failed' },
      data:  { status: 'running', startedAt: new Date() },
    });
    if (claimedFromFailed.count === 1) {
      priorStatus = 'failed';
    }
  }

  if (!priorStatus) {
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
    // ── Milestone 6: plan the session. On a dry run, generation is
    // skipped entirely inside planSession() — only validation runs. ──────
    const { generation, report, timings } = await planSession(sessionId, { dryRun: isDryRun });

    // Dry-run planning summary is built from the validator's own
    // statistics (assignmentsExisting), never from `generation` — on a
    // dry run `generation` is undefined by design (nothing was
    // generated). The dry-run shape uses assignmentsExisting rather than
    // assignmentsTotal: "total" means "after generation" on a real run,
    // which never happened here — reusing that field name for a
    // different concept would make the same field mean two different
    // things depending on which run type wrote it. assignmentsGenerated
    // is omitted entirely rather than reported as 0, since 0 would imply
    // generation ran and found nothing to create, when in fact
    // generation was never attempted at all.
    const planningSummary = isDryRun
      ? {
          assignmentsExisting: report.statistics.assignmentsExisting,
          warningCount:        report.summary.warningCount,
          blockingCount:       report.summary.blockingCount,
        }
      : {
          assignmentsTotal:     generation!.assignmentsTotal,
          assignmentsGenerated: generation!.assignmentsCreated,
          warningCount:         report.summary.warningCount,
          blockingCount:        report.summary.blockingCount,
        };

    if (!report.summary.canProceed) {
      // Blocking issue(s) found — the GA never starts.
      // A dry run must never leave a lasting side effect: release the
      // claim back to its exact prior state (status, startedAt,
      // finishedAt), the same as the success path below. Only a REAL run
      // that fails to start is patched to 'failed' — that reflects a
      // genuine failed attempt, not a preview.
      if (isDryRun) {
        await prisma.schedulingSession.updateMany({
          where: { sessionId, status: 'running' },
          data:  {
            status:     priorStatus,
            startedAt:  priorTimestamps!.startedAt,
            finishedAt: priorTimestamps!.finishedAt,
          },
        }).catch((patchErr) => {
          console.error(`[Scheduler] Failed to release session #${sessionId} after dry run:`, patchErr);
        });
      } else {
        await prisma.schedulingSession.updateMany({
          where: { sessionId, status: 'running' },
          data:  { status: 'failed', finishedAt: new Date() },
        }).catch((patchErr) => {
          console.error(`[Scheduler] Failed to patch session #${sessionId} to 'failed':`, patchErr);
        });
      }

      await writeAuditLog({
        entityType:  'scheduling_session',
        entityId:    sessionId,
        action:      isDryRun ? 'session_dry_run' : 'session_run',
        performedBy: userId,
        sessionId,
        metadata: {
          timings: { assignmentGenerationMs: timings.assignmentGenerationMs, validationMs: timings.validationMs },
          planningSummary,
        },
      }).catch((auditErr) => {
        console.error(`[Scheduler] Failed to write audit log for session #${sessionId}:`, auditErr);
      });

      return NextResponse.json(
        {
          success: false,
          message: `Session #${sessionId} is not ready to run: ${report.summary.blockingCount} blocking issue(s) found.`,
          data:    { report },
        },
        { status: 422 },
      );
    }

    if (isDryRun) {
      // No blocking issues — release the claim back to its exact prior
      // state. Nothing was actually scheduled or generated, so the
      // session should look exactly as it did before this request.
      await prisma.schedulingSession.updateMany({
        where: { sessionId, status: 'running' },
        data:  {
          status:     priorStatus,
          startedAt:  priorTimestamps!.startedAt,
          finishedAt: priorTimestamps!.finishedAt,
        },
      });

      await writeAuditLog({
        entityType:  'scheduling_session',
        entityId:    sessionId,
        action:      'session_dry_run',
        performedBy: userId,
        sessionId,
        metadata: {
          timings: { assignmentGenerationMs: timings.assignmentGenerationMs, validationMs: timings.validationMs },
          planningSummary,
        },
      }).catch((auditErr) => {
        console.error(`[Scheduler] Failed to write audit log for session #${sessionId}:`, auditErr);
      });

      return NextResponse.json({
        success: true,
        dryRun:  true,
        message: report.summary.warningCount > 0
          ? `Session #${sessionId} is ready to run, with ${report.summary.warningCount} warning(s) to review.`
          : `Session #${sessionId} is ready to run.`,
        data: { report },
      });
    }

    // ── Real run: proceed to the loader/engine/writer exactly as before ─────
    const loaderStart   = Date.now();
    const input         = await loadSchedulerData(sessionId);
    const loaderMs      = Date.now() - loaderStart;

    const gaStart        = Date.now();
    const engineResult   = runGA(input);
    const gaExecutionMs  = Date.now() - gaStart;

    const writerStart = Date.now();
    await writeResults(input, engineResult);
    const writerMs     = Date.now() - writerStart;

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
        timings: {
          assignmentGenerationMs: timings.assignmentGenerationMs,
          validationMs:           timings.validationMs,
          loaderMs,
          gaExecutionMs,
          writerMs,
        },
        planningSummary,
      },
    }).catch((auditErr) => {
      console.error(`[Scheduler] Failed to write audit log for session #${sessionId}:`, auditErr);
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
        warningCount:    report.summary.warningCount,
      },
    });

  } catch (err: unknown) {
    // ── Error recovery ───────────────────────────────────────────────────────
// ── Error recovery ───────────────────────────────────────────────────────
    // Best-effort status patch: if this fails (DB unavailable), the session
    // remains stuck in 'running' with no built-in recovery path — the PUT
    // /scheduling-sessions endpoint only permits 'failed' → 'pending', not
    // 'running' → 'pending'.
    //
    // A dry run must never leave a lasting side effect, even when it fails
    // with an unexpected exception (e.g. a DB outage mid-validation) — same
    // principle as the two release sites above, reusing the same
    // priorStatus/priorTimestamps captured before the claim. Only a REAL
    // run is patched to 'failed' here; that reflects a genuine failed
    // attempt, not a preview.
    const isInputError = err instanceof SchedulerInputError;

    if (isDryRun) {
      await prisma.schedulingSession.updateMany({
        where: { sessionId, status: 'running' },
        data:  {
          status:     priorStatus,
          startedAt:  priorTimestamps!.startedAt,
          finishedAt: priorTimestamps!.finishedAt,
        },
      }).catch((patchErr) => {
        console.error(`[Scheduler] Failed to release session #${sessionId} after dry run:`, patchErr);
      });
    } else {
      await prisma.schedulingSession.updateMany({
        where: { sessionId, status: 'running' },
        data:  { status: 'failed', finishedAt: new Date() },
      }).catch((patchErr) => {
        console.error(`[Scheduler] Failed to patch session #${sessionId} to 'failed':`, patchErr);
      });
    }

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