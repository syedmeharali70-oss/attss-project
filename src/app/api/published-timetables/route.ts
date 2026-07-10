/**
 * src/app/api/published-timetables/route.ts
 *
 * GET /api/published-timetables
 *
 * Returns all published timetables ordered by publication date descending
 * (most recent first). Includes session performance metrics, term label,
 * and the name of the administrator who performed the publish action.
 *
 * ── Design constraints ────────────────────────────────────────────────────────
 * • READ-ONLY. The publish workflow (POST /scheduling-sessions/[id]/publish)
 *   is the sole writer of PublishedTimetable rows.
 * • No filter, search, or pagination parameters. The total number of published
 *   timetables is bounded by the number of academic terms — at most one per
 *   term — making these features unnecessary at this scale.
 * • The response shape is a VERSIONED CONTRACT. Fields may be added additively
 *   but must never be renamed or removed.
 *
 * ── Response envelope ────────────────────────────────────────────────────────
 * Consistent with all prior phases:
 *   GET success: { success: true, data: [...], count: number }
 *   Error:       { success: false, message: string }
 *
 * ── Authorization ─────────────────────────────────────────────────────────────
 * ADMIN only (registered in src/middleware.ts routeAccess).
 */

import { NextRequest, NextResponse } from 'next/server';
import { prisma }                    from '@/lib/prisma';

// ── GET handler ───────────────────────────────────────────────────────────────

export async function GET(_request: NextRequest): Promise<NextResponse> {
  try {
    const rows = await prisma.publishedTimetable.findMany({
      select: {
        publishId:   true,
        sessionId:   true,
        termId:      true,
        publishedAt: true,
        notes:       true,
        // Term label
        term: {
          select: { label: true },
        },
        // Publisher's display name — User.name is the correct field
        // (User model has `name`, not `fullName`; Faculty.fullName is separate)
        publishedByUser: {
          select: { name: true },
        },
        // Session performance metrics
        session: {
          select: {
            fitnessScore:    true,
            hardViolations:  true,
            softViolations:  true,
            generationCount: true,
          },
        },
      },
      orderBy: { publishedAt: 'desc' },
    });

    // Flatten each row into the versioned response contract.
    // Keeping this mapping explicit ensures the contract is clear at a glance
    // and is not silently affected by future schema changes.
    const data = rows.map((r) => ({
      publishId:        r.publishId,
      sessionId:        r.sessionId,
      termId:           r.termId,
      termLabel:        r.term.label,
      publishedAt:      r.publishedAt.toISOString(),
      publishedByName:  r.publishedByUser.name,
      notes:            r.notes,
      fitnessScore:     r.session.fitnessScore,
      hardViolations:   r.session.hardViolations,
      softViolations:   r.session.softViolations,
      generationCount:  r.session.generationCount,
    }));

    return NextResponse.json({
      success: true,
      data,
      count: data.length,
    });

  } catch (error) {
    console.error('GET /api/published-timetables error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to fetch published timetables' },
      { status: 500 },
    );
  }
}