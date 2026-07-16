/**
 * src/app/api/timetable-versions/route.ts
 *
 * GET  /api/timetable-versions?termId=X  — list all versions for a term
 * POST /api/timetable-versions            — create a new named version snapshot
 *
 * Authorization: ADMIN only.
 *   Enforced by the '/api/timetable-versions': ['ADMIN'] entry in middleware.ts.
 */

import { NextRequest, NextResponse }                         from 'next/server';
import { createVersionSchema, formatZodErrors }              from '@/lib/validation';
import { createVersion, VersionServiceError }                from '@/lib/versionService';
import { prisma }                                            from '@/lib/prisma';

// ── GET /api/timetable-versions?termId=X ─────────────────────────────────────
//
// Returns all TimetableVersion rows for the given term, newest first.
// Each row includes an `isActive` boolean derived from the term's
// PublishedTimetable.activeVersionId.

export async function GET(request: NextRequest): Promise<NextResponse> {
  const rawUserId = request.headers.get('x-user-id');
  if (!rawUserId || isNaN(parseInt(rawUserId, 10))) {
    return NextResponse.json(
      { success: false, message: 'Authentication required' },
      { status: 401 },
    );
  }

  const { searchParams } = new URL(request.url);
  const rawTermId = searchParams.get('termId');
  if (!rawTermId) {
    return NextResponse.json(
      { success: false, message: '`termId` query parameter is required' },
      { status: 400 },
    );
  }
  const termId = parseInt(rawTermId, 10);
  if (isNaN(termId) || termId <= 0) {
    return NextResponse.json(
      { success: false, message: '`termId` must be a positive integer' },
      { status: 400 },
    );
  }

  try {
    // Resolve the active version pointer for this term.
    const published = await prisma.publishedTimetable.findUnique({
      where:  { termId },
      select: { activeVersionId: true },
    });
    const activeVersionId = published?.activeVersionId ?? null;

    // Fetch all versions ordered newest first.
    const versions = await prisma.timetableVersion.findMany({
      where:   { termId },
      orderBy: { versionNumber: 'desc' },
      select: {
        versionId:     true,
        versionNumber: true,
        label:         true,
        description:   true,
        createdAt:     true,
        entryCount:    true,
        createdByUser: { select: { name: true } },
      },
    });

    return NextResponse.json({
      success: true,
      data: {
        activeVersionId,
        versions: versions.map((v) => ({
          versionId:     v.versionId,
          versionNumber: v.versionNumber,
          label:         v.label,
          description:   v.description,
          createdAt:     v.createdAt.toISOString(),
          entryCount:    v.entryCount,
          createdByName: v.createdByUser.name,
          isActive:      v.versionId === activeVersionId,
        })),
      },
    });
  } catch (err: unknown) {
    console.error('[GET /api/timetable-versions] unexpected error:', err);
    return NextResponse.json(
      { success: false, message: 'An unexpected error occurred. Please try again.' },
      { status: 500 },
    );
  }
}

// ── POST /api/timetable-versions ──────────────────────────────────────────────

export async function POST(request: NextRequest): Promise<NextResponse> {
  const rawUserId = request.headers.get('x-user-id');
  const createdBy = rawUserId ? parseInt(rawUserId, 10) : NaN;
  if (!rawUserId || isNaN(createdBy)) {
    return NextResponse.json(
      { success: false, message: 'Authentication required' },
      { status: 401 },
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { success: false, message: 'Request body must be valid JSON' },
      { status: 400 },
    );
  }

  const parsed = createVersionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, message: 'Validation failed', errors: formatZodErrors(parsed.error) },
      { status: 400 },
    );
  }

  const { termId, label, description } = parsed.data;

  try {
    const version = await createVersion({ termId, label, description, createdBy });
    return NextResponse.json(
      {
        success: true,
        message: `Version V${version.versionNumber} saved successfully.`,
        data: {
          versionId:     version.versionId,
          versionNumber: version.versionNumber,
          label:         version.label,
          description:   version.description,
          termId:        version.termId,
          sessionId:     version.sessionId,
          createdBy:     version.createdBy,
          createdAt:     version.createdAt.toISOString(),
          entryCount:    version.entryCount,
        },
      },
      { status: 201 },
    );
  } catch (err: unknown) {
    if (err instanceof VersionServiceError) {
      return NextResponse.json(
        { success: false, message: err.message },
        { status: err.statusCode },
      );
    }
    console.error('[POST /api/timetable-versions] unexpected error:', err);
    return NextResponse.json(
      { success: false, message: 'An unexpected error occurred. Please try again.' },
      { status: 500 },
    );
  }
}