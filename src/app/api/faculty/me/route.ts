/**
 * src/app/api/faculty/me/route.ts
 *
 * GET /api/faculty/me
 *
 * Returns the facultyId of the authenticated FACULTY user.
 * Used by the consumer timetable page to resolve the calling
 * user's identity into the facultyId needed for the by-faculty
 * timetable URL parameter.
 *
 * Authorization: covered by '/api/faculty' in middleware routeAccess
 * (ADMIN + FACULTY allowed). Middleware injects x-user-id.
 *
 * Response:
 *   200  { success: true, data: { facultyId: number, facultyType: string } }
 *   404  faculty record not found for this user
 *   401  x-user-id missing (should not happen — middleware guards)
 */

import { NextRequest, NextResponse } from 'next/server';
import { prisma }                    from '@/lib/prisma';
import { createErrorResponse }       from '@/lib/auth';

export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const rawUserId = request.headers.get('x-user-id');
    const userId    = rawUserId ? parseInt(rawUserId, 10) : NaN;

    if (!rawUserId || isNaN(userId)) {
      return NextResponse.json(
        createErrorResponse('Authentication required', 401),
        { status: 401 },
      );
    }

    const faculty = await prisma.faculty.findUnique({
      where:  { userId },
      select: { facultyId: true, facultyType: true },
    });

    if (!faculty) {
      return NextResponse.json(
        createErrorResponse('No faculty record found for this account', 404),
        { status: 404 },
      );
    }

    // Apply schema default when DB column is NULL — the Prisma schema declares
    // @default(permanent), so a NULL value means the same thing as 'permanent'.
    const rawType     = faculty.facultyType ?? 'permanent';
    const facultyType = rawType.charAt(0).toUpperCase() + rawType.slice(1);

    return NextResponse.json({
      success: true,
      data: { facultyId: faculty.facultyId, facultyType },
    });

  } catch (error) {
    console.error('GET /api/faculty/me error:', error);
    return NextResponse.json(
      createErrorResponse('Server error', 500),
      { status: 500 },
    );
  }
}