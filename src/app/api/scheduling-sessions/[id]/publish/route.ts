/**
 * src/app/api/scheduling-sessions/[id]/publish/route.ts
 *
 * POST /api/scheduling-sessions/[id]/publish
 *
 * Publishes a completed scheduling session. This is an irreversible one-way
 * transition: completed → published.
 *
 * ── Pre-transaction validation ────────────────────────────────────────────────
 *   1. Parse and validate sessionId from the URL parameter.
 *   2. Extract the authenticated user's ID from the x-user-id header
 *      (injected by middleware after JWT verification).
 *   3. Load the scheduling session — 404 if not found.
 *   4. Verify session.status === 'completed' — 409 otherwise.
 *   5. Verify no PublishedTimetable exists for session.termId — 409 otherwise.
 *
 * ── Transaction (Prisma interactive, fully atomic) ────────────────────────────
 *   Step 1: Read all live ConstraintViolation rows for this session.
 *   Step 2: Archive them into ConstraintViolationArchive (preserving original
 *           violationId, sessionId, entryId, severity, violationType,
 *           description, and createdAt). Skipped for zero-violation sessions.
 *   Step 3: Delete all live ConstraintViolation rows for this session.
 *   Step 4: Create the PublishedTimetable row.
 *   Step 5: Update SchedulingSession.status = 'published'.
 *
 * ── Rollback guarantee ────────────────────────────────────────────────────────
 *   If any step fails, the entire transaction rolls back. The system returns
 *   to its pre-publish state: session remains 'completed', live violations
 *   remain intact, no archive rows are committed, no PublishedTimetable exists.
 *
 * ── Race condition ────────────────────────────────────────────────────────────
 *   The @@unique(termId) constraint on PublishedTimetable is the authoritative
 *   guard against two simultaneous publishes for the same term. If the
 *   pre-transaction check passes for both requests but one commits first, the
 *   second will receive a Prisma P2002 error at Step 4, which is caught and
 *   returned as HTTP 409.
 *
 * ── Authorization ─────────────────────────────────────────────────────────────
 *   ADMIN only (registered in src/middleware.ts routeAccess).
 */

import { NextRequest, NextResponse } from 'next/server';
import { prisma }                    from '@/lib/prisma';
import { writeAuditLog }             from '@/lib/auditService';
import { publishBodySchema, formatZodErrors } from '@/lib/validation';

// ── Prisma error type guard ───────────────────────────────────────────────────
// Replicates the pattern established in writer.ts — not extracted to a shared
// utility because the routes do not share a common lib layer with the scheduler.

function isPrismaKnownError(err: unknown): err is { code: string; meta?: unknown } {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    typeof (err as { code: unknown }).code === 'string'
  );
}

// ── POST handler ──────────────────────────────────────────────────────────────

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  try {
    const { id } = await params;
    // ── 1. Parse sessionId ─────────────────────────────────────────────────
    const raw = parseInt(id, 10);
    if (isNaN(raw) || raw <= 0) {
      return NextResponse.json(
        { success: false, message: 'Valid session ID required' },
        { status: 400 },
      );
    }
    const sessionId = raw;

    // ── 2. Extract authenticated userId ────────────────────────────────────
    // The middleware decodes the JWT and injects x-user-id into every
    // request that passes RBAC. A missing or invalid value here indicates
    // the request bypassed the middleware (misconfiguration) and must be
    // rejected with 401 rather than 500.
    const rawUserId = request.headers.get('x-user-id');
    const userId    = rawUserId ? parseInt(rawUserId, 10) : NaN;
    if (!rawUserId || isNaN(userId)) {
      return NextResponse.json(
        { success: false, message: 'Authentication required' },
        { status: 401 },
      );
    }

    // ── 3. Parse request body ──────────────────────────────────────────────
    let body: { notes?: string | null } = {};
    const contentType = request.headers.get('content-type') ?? '';
    if (contentType.includes('application/json')) {
      try {
        body = await request.json();
      } catch {
        return NextResponse.json(
          { success: false, message: 'Invalid JSON body' },
          { status: 400 },
        );
      }
    }

    const parsed = publishBodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(parsed.error) },
        { status: 400 },
      );
    }
    const { notes } = parsed.data;

    // ── 4. Load session (pre-transaction) ──────────────────────────────────
    const session = await prisma.schedulingSession.findUnique({
      where:  { sessionId },
      select: {
        sessionId:      true,
        status:         true,
        termId:         true,
        hardViolations: true,
        softViolations: true,
      },
    });

    if (!session) {
      return NextResponse.json(
        { success: false, message: `Scheduling session #${sessionId} not found` },
        { status: 404 },
      );
    }

    // ── 5. Status precondition ─────────────────────────────────────────────
    if (session.status !== 'completed') {
      return NextResponse.json(
        {
          success: false,
          message: `Session #${sessionId} cannot be published. ` +
                   `Current status is '${session.status}'; only 'completed' sessions can be published.`,
        },
        { status: 409 },
      );
    }

    // ── 6. Duplicate publish precondition ──────────────────────────────────
    const existingPublish = await prisma.publishedTimetable.findUnique({
      where:  { termId: session.termId },
      select: { publishId: true, sessionId: true },
    });

    if (existingPublish) {
      return NextResponse.json(
        {
          success: false,
          message: `A timetable for this term has already been published ` +
                   `(session #${existingPublish.sessionId}).`,
        },
        { status: 409 },
      );
    }

    // ── 7. Atomic publish transaction ──────────────────────────────────────
    const { published, archivedCount } = await prisma.$transaction(async (tx) => {
      // Step 1: Read live violations inside the transaction for snapshot
      // consistency — ensures the set being archived matches what is deleted.
      const liveViolations = await tx.constraintViolation.findMany({
        where:  { sessionId },
        select: {
          violationId:   true,
          sessionId:     true,
          entryId:       true,
          severity:      true,
          violationType: true,
          description:   true,
          geneSnapshot:  true,
          createdAt:     true,
        },
      });

      // Step 2: Archive (only if violations exist).
      // violationId is the natural PK in the archive — it preserves the original
      // ID so that any historical references to a violation remain stable.
      // archivedAt defaults to now() in the schema.
      if (liveViolations.length > 0) {
        await tx.constraintViolationArchive.createMany({
          data: liveViolations.map((v) => ({
            violationId:   v.violationId,
            sessionId:     v.sessionId,
            entryId:       v.entryId,
            severity:      v.severity,
            violationType: v.violationType,
            description:   v.description,
            geneSnapshot:  v.geneSnapshot ?? undefined,
            createdAt:     v.createdAt,    // preserve original creation timestamp
          })),
        });
      }

      // Step 3: Delete live violations (unconditional — even zero-violation
      // sessions go through this step for a clean, predictable transaction).
      await tx.constraintViolation.deleteMany({ where: { sessionId } });

      // Step 4: Create PublishedTimetable.
      // The @@unique(termId) constraint is the final guard against race conditions.
      // A P2002 here is caught at the outer try/catch and returned as 409.
      const publishedRecord = await tx.publishedTimetable.create({
        data: {
          sessionId,
          termId:      session.termId,
          publishedBy: userId,
          notes:       notes ?? null,
        },
        select: {
          publishId:   true,
          sessionId:   true,
          termId:      true,
          publishedAt: true,
          notes:       true,
          term: { select: { label: true } },
        },
      });

      // Step 5: Mark session as published.
      await tx.schedulingSession.update({
        where: { sessionId },
        data:  { status: 'published' },
      });

      return {
        published:     publishedRecord,
        archivedCount: liveViolations.length,
      };
    });

    // Best-effort audit write — after the primary transaction commits.
    await writeAuditLog({
      entityType:  'published_timetable',
      entityId:    published.publishId,
      action:      'publish',
      performedBy: userId,
      termId:      published.termId,
      sessionId:   published.sessionId,
      metadata:    { sessionId: published.sessionId, termId: published.termId },
    });

    return NextResponse.json({
      success: true,
      message: 'Timetable published successfully.',
      data: {
        publishId:              published.publishId,
        sessionId:              published.sessionId,
        termId:                 published.termId,
        termLabel:              published.term.label,
        publishedAt:            published.publishedAt.toISOString(),
        notes:                  published.notes,
        archivedViolationCount: archivedCount,
      },
    });

  } catch (err: unknown) {
    // ── P2002 race condition on @@unique(termId) ───────────────────────────
    if (isPrismaKnownError(err) && err.code === 'P2002') {
      return NextResponse.json(
        {
          success: false,
          message: 'A timetable for this term has already been published. ' +
                   'The publish action was rejected.',
        },
        { status: 409 },
      );
    }

    console.error('POST /api/scheduling-sessions/[id]/publish error:', err);
    return NextResponse.json(
      { success: false, message: 'Failed to publish timetable' },
      { status: 500 },
    );
  }
}