/**
 * src/app/api/analytics/sessions/route.ts
 *
 * GET /api/analytics/sessions
 *
 * Returns analytics dashboard data. The session list is paginated; KPIs,
 * status distribution, and violation aggregates always reflect the full
 * filter window regardless of the current page.
 *
 * Authorization: ADMIN only — '/api/analytics': ['ADMIN'] in middleware.ts.
 *
 * Query parameters:
 *   termId   — optional: scope to one academic term
 *   from     — optional: UTC ISO lower bound on createdAt (inclusive)
 *   to       — optional: UTC ISO upper bound on createdAt (inclusive)
 *   preset   — optional: "7d" | "30d" | "90d"; from/to take precedence
 *   page     — optional: 1-based page number (default 1); clamped to totalPages
 *   pageSize — optional: rows per page, 1–200 (default 25)
 *   sortBy   — optional: createdAt | fitnessScore | hardViolations |
 *                        softViolations (default createdAt)
 *   sortDir  — optional: asc | desc (default desc)
 *
 * Query strategy (two-phase parallel):
 *   Phase 1 (6 queries in parallel):
 *     a. Paginated session page     — display rows only (skip/take + sortBy/sortDir)
 *     b. KPI aggregate              — _count + _avg over ALL matching sessions
 *     c. Status groupBy             — over ALL matching sessions
 *     d. Published session IDs      — lightweight: sessionId only, ALL published
 *     e. Duration data              — startedAt + finishedAt only, ALL sessions
 *                                     with both timestamps (Prisma cannot _avg
 *                                     a derived column)
 *     f. perfectSchedules count     — parallel with the rest; no serial round-trip
 *
 *   Phase 2 (2 queries in parallel, scoped to publishedSessionIds from (d)):
 *     topViolationTypes + violationBySeverity from ConstraintViolationArchive
 *
 *   Page clamping: if the requested page > totalPages (from kpiAgg count),
 *   the session page is re-fetched at page = totalPages. This avoids the
 *   silent empty-result problem when ?page=999999 is requested.
 */

import { NextRequest, NextResponse }                          from 'next/server';
import { prisma }                                             from '@/lib/prisma';
import { analyticsQuerySchema, formatZodErrors }              from '@/lib/validation';
import {
  resolvePreset,
  durationSeconds,
  buildOrderBy,
  type AnalyticsSortKey,
  type SortDir,
}                                                             from '@/lib/analytics';

// ── Shared session SELECT shape ───────────────────────────────────────────────
// Defined once and reused for both the paginated page query and the potential
// clamp re-fetch, keeping the two in sync automatically.

const SESSION_SELECT = {
  sessionId:       true,
  status:          true,
  fitnessScore:    true,
  hardViolations:  true,
  softViolations:  true,
  generationCount: true,
  startedAt:       true,
  finishedAt:      true,
  createdAt:       true,
  term: {
    select: { termId: true, label: true },
  },
  publishedTimetable: {
    select: {
      publishedAt:     true,
      publishedByUser: { select: { name: true } },
    },
  },
} as const;

function shapeSession(s: {
  sessionId: number; status: string; fitnessScore: number | null;
  hardViolations: number | null; softViolations: number | null;
  generationCount: number | null; startedAt: Date | null; finishedAt: Date | null;
  createdAt: Date;
  term: { termId: number; label: string };
  publishedTimetable: { publishedAt: Date; publishedByUser: { name: string } } | null;
}) {
  return {
    sessionId:       s.sessionId,
    termId:          s.term.termId,
    termLabel:       s.term.label,
    status:          s.status,
    fitnessScore:    s.fitnessScore,
    hardViolations:  s.hardViolations,
    softViolations:  s.softViolations,
    generationCount: s.generationCount,
    durationSeconds: durationSeconds(s.startedAt, s.finishedAt),
    createdAt:       s.createdAt.toISOString(),
    isPublished:     s.publishedTimetable !== null,
    publishedAt:     s.publishedTimetable?.publishedAt.toISOString() ?? null,
    publishedBy:     s.publishedTimetable?.publishedByUser.name     ?? null,
  };
}

// ── Handler ───────────────────────────────────────────────────────────────────

export async function GET(request: NextRequest): Promise<NextResponse> {

  // ── Auth ────────────────────────────────────────────────────────────────────
  const rawUserId = request.headers.get('x-user-id');
  if (!rawUserId || isNaN(parseInt(rawUserId, 10))) {
    return NextResponse.json(
      { success: false, message: 'Authentication required' },
      { status: 401 },
    );
  }

  // ── Params ──────────────────────────────────────────────────────────────────
  const { searchParams } = new URL(request.url);
  const rawQuery: Record<string, string> = {};
  for (const [k, v] of searchParams.entries()) rawQuery[k] = v;

  const parsed = analyticsQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, message: 'Invalid query parameters', errors: formatZodErrors(parsed.error) },
      { status: 400 },
    );
  }

  const { termId, preset, page, pageSize } = parsed.data;
  // Cast to the narrowed union; the schema enum guarantees these values.
  const sortBy  = parsed.data.sortBy  as AnalyticsSortKey;
  const sortDir = parsed.data.sortDir as SortDir;
  let { from, to } = parsed.data;
  if (preset && !from) from = resolvePreset(preset).toISOString();

  // ── Shared filter clause ────────────────────────────────────────────────────
  const sessionWhere = {
    ...(termId !== undefined && { termId }),
    ...(from !== undefined || to !== undefined
      ? { createdAt: {
            ...(from !== undefined && { gte: new Date(from) }),
            ...(to   !== undefined && { lte: new Date(to)   }),
          },
        }
      : {}),
  };

  // Type-safe orderBy from shared helper (no dynamic property access).
  const orderBy = buildOrderBy(sortBy, sortDir);

  try {
    // ── Step 1: obtain totalCount to clamp the requested page ─────────────────
    // Fetching totalCount first (one query) lets us compute effectivePage before
    // the paginated findMany fires. This guarantees exactly ONE findMany regardless
    // of whether the requested page is valid — no conditional re-fetch needed.
    const kpiAgg = await prisma.schedulingSession.aggregate({
      where:  sessionWhere,
      _count: { sessionId: true },
      _avg:   { fitnessScore: true, hardViolations: true, softViolations: true },
    });

    const totalCount   = kpiAgg._count.sessionId;
    const totalPages   = Math.max(1, Math.ceil(totalCount / pageSize));
    // Clamp: if the requested page exceeds what exists, use the last valid page.
    // Math.min handles the case gracefully regardless of the requested value.
    const effectivePage = Math.min(page, totalPages);

    // ── Step 2: 5 remaining queries in parallel ───────────────────────────────
    // effectivePage is now known, so the paginated findMany uses the correct
    // skip offset in a single query — no second findMany ever needed.
    const [
      sessionPage,
      statusGroups,
      publishedIdRows,
      durationRows,
      perfectSchedules,
    ] = await Promise.all([

      // a. Current page of sessions (display fields only).
      prisma.schedulingSession.findMany({
        where:   sessionWhere,
        orderBy,
        skip:    (effectivePage - 1) * pageSize,
        take:    pageSize,
        select:  SESSION_SELECT,
      }),

      // b. Status distribution over ALL matching sessions.
      prisma.schedulingSession.groupBy({
        by:     ['status'],
        where:  sessionWhere,
        _count: { sessionId: true },
      }),

      // c. Published session IDs — lightweight (sessionId + termLabel only).
      //    Used to scope phase-2 violation archive queries to the filter window.
      prisma.schedulingSession.findMany({
        where:  { ...sessionWhere, publishedTimetable: { isNot: null } },
        select: { sessionId: true, term: { select: { label: true } } },
      }),

      // d. Duration pairs — only sessions with both timestamps.
      //    Prisma cannot aggregate a derived column (finishedAt - startedAt),
      //    so avgDurationSeconds is computed in application code.
      prisma.schedulingSession.findMany({
        where:  { ...sessionWhere, startedAt: { not: null }, finishedAt: { not: null } },
        select: { startedAt: true, finishedAt: true },
      }),

      // e. perfectSchedules — count of terminal sessions with zero hard violations.
      prisma.schedulingSession.count({
        where: {
          ...sessionWhere,
          hardViolations: 0,
          status:         { notIn: ['pending', 'running'] },
        },
      }),
    ]);

    // ── Extract IDs and build term map ────────────────────────────────────────
    const publishedSessionIds = publishedIdRows.map((r) => r.sessionId);
    const sessionTermMap       = new Map(publishedIdRows.map((r) => [r.sessionId, r.term.label]));

    // ── Phase 2: violation archive queries (scoped to filter window) ──────────
    const [violationTypeRows, violationBySeverityRows] = publishedSessionIds.length > 0
      ? await Promise.all([
          prisma.constraintViolationArchive.groupBy({
            by:      ['violationType', 'severity'],
            where:   { sessionId: { in: publishedSessionIds } },
            _count:  { violationId: true },
            orderBy: { _count: { violationId: 'desc' } },
            take:    10,
          }),
          prisma.constraintViolationArchive.groupBy({
            by:     ['sessionId', 'severity'],
            where:  { sessionId: { in: publishedSessionIds } },
            _count: { violationId: true },
          }),
        ])
      : [[], []];

    // ── Derive KPIs ───────────────────────────────────────────────────────────
    const publishedCount = publishedSessionIds.length;

    type StatusCounts = Record<
      'pending' | 'running' | 'completed' | 'failed' | 'published',
      number
    >;
    const statusCounts: StatusCounts = {
      pending: 0, running: 0, completed: 0, failed: 0, published: 0,
    };
    for (const g of statusGroups) {
      const key = g.status as keyof StatusCounts;
      if (key in statusCounts) statusCounts[key] = g._count.sessionId;
    }

    const durationsMs = (durationRows as { startedAt: Date; finishedAt: Date }[])
      .map((r) => r.finishedAt.getTime() - r.startedAt.getTime());

    const avgDurationSeconds = durationsMs.length > 0
      ? Math.round(durationsMs.reduce((a, b) => a + b, 0) / durationsMs.length / 1000)
      : null;

    // ── violationsByTerm ──────────────────────────────────────────────────────
    const termViolations = new Map<string, { hardCount: number; softCount: number }>();
    for (const row of violationBySeverityRows) {
      const label = sessionTermMap.get(row.sessionId);
      if (!label) continue;
      const entry = termViolations.get(label) ?? { hardCount: 0, softCount: 0 };
      if (row.severity === 'hard') entry.hardCount += row._count.violationId;
      else                         entry.softCount += row._count.violationId;
      termViolations.set(label, entry);
    }

    // ── Return ────────────────────────────────────────────────────────────────
    return NextResponse.json({
      success: true,
      data: {
        kpis: {
          totalSessions:      totalCount,
          publishedCount,
          avgFitnessScore:    kpiAgg._avg.fitnessScore   ?? null,
          avgHardViolations:  kpiAgg._avg.hardViolations ?? null,
          avgSoftViolations:  kpiAgg._avg.softViolations ?? null,
          avgDurationSeconds,
          perfectSchedules,
          statusCounts,
        },
        sessions:   sessionPage.map(shapeSession),
        pagination: {
          page:       effectivePage,
          pageSize,
          totalCount,
          totalPages,
        },
        topViolationTypes: violationTypeRows.map((v) => ({
          violationType: v.violationType,
          severity:      v.severity,
          count:         v._count.violationId,
        })),
        violationsByTerm: Array.from(termViolations.entries()).map(
          ([termLabel, counts]) => ({ termLabel, ...counts }),
        ),
      },
    });

  } catch (err: unknown) {
    console.error('[GET /api/analytics/sessions] unexpected error:', err);
    return NextResponse.json(
      { success: false, message: 'An unexpected error occurred. Please try again.' },
      { status: 500 },
    );
  }
}