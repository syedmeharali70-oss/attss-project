/**
 * src/app/api/timetable-staging/route.ts
 *
 * GET /api/timetable-staging?sessionId=X
 *
 * Returns the per-generation best fitness scores for a scheduling session.
 * This data drives the convergence chart in the timetable result view.
 *
 * ── Data source ──────────────────────────────────────────────────────────────
 * TimetableStaging rows are written by writer.ts (Phase 17D) during every
 * successful scheduler run. Each row carries a generation number and a fitness
 * score. This endpoint aggregates them to one data point per generation —
 * the minimum (best) fitness seen in that generation — ordered ascending.
 *
 * ── Design decisions ─────────────────────────────────────────────────────────
 * • READ-ONLY. Staging data is written exclusively by the scheduler.
 * • A single groupBy query is all that is needed. No session existence check
 *   is performed: empty staging data (no rows for this sessionId) is a valid
 *   and meaningful response — it means the session has not been run or the
 *   run predates staging. The UI renders a "no data" placeholder in that case.
 *   The caller (the timetable result page) already holds the session object
 *   from the timetable-entries API response and can determine why staging data is absent.
 * • Reuses timetableSessionParamSchema from validation.ts (shared with 18A).
 *
 * ── Index utilisation ────────────────────────────────────────────────────────
 * The query uses WHERE { sessionId } + GROUP BY generation.
 * This matches the leading two columns of ix_stg_session_gen
 * (sessionId, generation, chromosome), allowing MySQL to evaluate both the
 * filter and the grouping from the same index without a full table scan.
 *
 * ── Response envelope ────────────────────────────────────────────────────────
 * Consistent with all prior phases:
 *   GET success: { success: true, data: { sessionId, generations, count } }
 *   Error:       { success: false, message: string }
 *
 * ── Authorization ────────────────────────────────────────────────────────────
 * ADMIN only (registered in src/middleware.ts routeAccess).
 */

import { NextRequest, NextResponse } from 'next/server';
import { prisma }                    from '@/lib/prisma';
import { timetableSessionParamSchema, formatZodErrors } from '@/lib/validation';

// ── GET handler ───────────────────────────────────────────────────────────────

export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    // ── Parse + validate query params ───────────────────────────────────────
    const { searchParams } = new URL(request.url);
    const rawParams        = { sessionId: searchParams.get('sessionId') ?? undefined };

    const parsed = timetableSessionParamSchema.safeParse(rawParams);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(parsed.error) },
        { status: 400 },
      );
    }
    const { sessionId } = parsed.data;

    // ── Aggregate best fitness per generation ───────────────────────────────
    // groupBy returns one object per generation value, with _min.fitness
    // representing the lowest (best) fitness score recorded in that generation.
    // Ordered ascending so that generation 1 is first in the array.
    //
    // Returns [] when no staging rows exist for this sessionId — the frontend
    // handles this case by rendering a "no convergence data available" message.
    const rows = await prisma.timetableStaging.groupBy({
      by:      ['generation'],
      where:   { sessionId },
      _min:    { fitness: true },
      orderBy: { generation: 'asc' },
    });

    // ── Map to response shape ────────────────────────────────────────────────
    // Rename _min.fitness → bestFitness for a clean client-facing field name.
    // fitness is Float? in the schema (nullable) so bestFitness is number | null.
    const generations = rows.map((row) => ({
      generation:  row.generation,
      bestFitness: row._min.fitness,
    }));

    return NextResponse.json({
      success: true,
      data: {
        sessionId,
        generations,
        count: generations.length,
      },
    });

  } catch (error) {
    console.error('GET /api/timetable-staging error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to fetch timetable staging data' },
      { status: 500 },
    );
  }
}