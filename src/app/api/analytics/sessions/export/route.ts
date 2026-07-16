/**
 * src/app/api/analytics/sessions/export/route.ts
 *
 * GET /api/analytics/sessions/export
 *
 * Returns all sessions matching the current filters as a CSV file.
 * No pagination — the entire matching dataset is exported.
 *
 * Accepts the same filter params as the main endpoint (termId, from, to, preset)
 * and the same sort params (sortBy, sortDir).
 * Does NOT accept page / pageSize — export is always the full result.
 *
 * Authorization: ADMIN only (covered by '/api/analytics' prefix in middleware).
 *
 * Response: text/csv with Content-Disposition: attachment; filename=...
 */

import { NextRequest, NextResponse }             from 'next/server';
import { prisma }                                from '@/lib/prisma';
import { analyticsQuerySchema, formatZodErrors } from '@/lib/validation';
import {
  resolvePreset,
  durationSeconds,
  buildOrderBy,
  escapeCsv,
  type AnalyticsSortKey,
  type SortDir,
}                                                from '@/lib/analytics';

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

  // Reuse the analytics schema — page/pageSize/sortBy/sortDir are optional
  // and will use defaults; we only read the filter fields here.
  const parsed = analyticsQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, message: 'Invalid query parameters', errors: formatZodErrors(parsed.error) },
      { status: 400 },
    );
  }

  const { termId, preset, sortBy, sortDir } = parsed.data;
  let { from, to } = parsed.data;
  if (preset && !from) from = resolvePreset(preset).toISOString();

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

  const orderBy = buildOrderBy(sortBy as AnalyticsSortKey, sortDir as SortDir);

  try {
    // Fetch the complete dataset — no skip/take.
    const rows = await prisma.schedulingSession.findMany({
      where:   sessionWhere,
      orderBy,
      select: {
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
      },
    });

    // Build CSV.
    const headers = [
      'Session ID', 'Term', 'Status',
      'Fitness Score', 'Hard Violations', 'Soft Violations',
      'Generations', 'Duration (s)', 'Run Date',
      'Published', 'Published At', 'Published By',
    ];

    const dataRows = rows.map((s) => {
      const dur = durationSeconds(s.startedAt, s.finishedAt);
      return [
        s.sessionId, s.term.label, s.status,
        s.fitnessScore, s.hardViolations, s.softViolations,
        s.generationCount, dur,
        s.createdAt.toISOString(),
        s.publishedTimetable !== null,
        s.publishedTimetable?.publishedAt.toISOString() ?? null,
        s.publishedTimetable?.publishedByUser.name     ?? null,
      ].map(escapeCsv).join(',');
    });

    const csv      = [headers.map(escapeCsv).join(','), ...dataRows].join('\n');
    const filename = `analytics-sessions-${new Date().toISOString().slice(0, 10)}.csv`;

    return new NextResponse(csv, {
      status:  200,
      headers: {
        'Content-Type':        'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control':       'no-store',
      },
    });

  } catch (err: unknown) {
    console.error('[GET /api/analytics/sessions/export] unexpected error:', err);
    return NextResponse.json(
      { success: false, message: 'An unexpected error occurred. Please try again.' },
      { status: 500 },
    );
  }
}