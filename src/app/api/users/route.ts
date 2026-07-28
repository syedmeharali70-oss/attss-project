/**
 * src/app/api/users/route.ts
 *
 * GET /api/users
 *
 * Returns a paginated list of all user accounts.
 * Supports optional query filters:
 *   ?role=admin|faculty|student
 *   ?search=<name or email substring>
 *   ?status=active|inactive
 *
 * Authorization: ADMIN only. Enforced by middleware + x-user-role header.
 *
 * Response: { success: true, data: UserRecord[], count: number }
 */

import { NextRequest, NextResponse } from 'next/server';
import { prisma }                    from '@/lib/prisma';
import { createErrorResponse }       from '@/lib/auth';
import type { Role }                 from '@prisma/client';

export async function GET(request: NextRequest): Promise<NextResponse> {
  // ── Auth ──────────────────────────────────────────────────────────────────
  const role = request.headers.get('x-user-role');
  if (role !== 'ADMIN') {
    return NextResponse.json(
      createErrorResponse('Access denied. Admin role required.', 403),
      { status: 403 },
    );
  }

  try {
    const { searchParams } = new URL(request.url);
    const roleFilter   = searchParams.get('role')?.toLowerCase();
    const searchFilter = searchParams.get('search')?.trim();
    const statusFilter = searchParams.get('status');

    // ── Build Prisma where clause ──────────────────────────────────────────
    const where: {
      role?:     Role;
      isActive?: boolean;
      OR?: { name: { contains: string }; email?: undefined }[] |
           { email: { contains: string }; name?: undefined }[];
    } = {};

    if (roleFilter && ['admin', 'faculty', 'student'].includes(roleFilter)) {
      // roleFilter is validated above to be exactly one of the three Role
      // enum values (the enum itself is lowercase — 'admin' | 'faculty' |
      // 'student' — so the runtime value here was always correct; only the
      // where clause's own type annotation was wrong, hence the cast).
      where.role = roleFilter as Role;
    }

    if (statusFilter === 'active')   where.isActive = true;
    if (statusFilter === 'inactive') where.isActive = false;

    if (searchFilter) {
      (where as Record<string, unknown>).OR = [
        { name:  { contains: searchFilter } },
        { email: { contains: searchFilter } },
      ];
    }

    const users = await prisma.user.findMany({
      where,
      select: {
        userId:    true,
        name:      true,
        email:     true,
        role:      true,
        isActive:  true,
        createdAt: true,
        // LEFT JOIN: null for admin/student, { facultyType } for faculty users.
        // Single query — no N+1.
        faculty:   { select: { facultyType: true } },
      },
      orderBy: [
        { role:      'asc' },
        { createdAt: 'desc' },
      ],
    });

    const data = users.map((u) => {
      // Apply schema default fallback: null column → 'permanent' (matches @default).
      // faculty relation is null for non-faculty users.
      const rawType     = u.faculty?.facultyType ?? (u.role === 'faculty' ? 'permanent' : null);
      const facultyType = rawType
        ? rawType.charAt(0).toUpperCase() + rawType.slice(1)
        : null;

      return {
        userId:      u.userId,
        name:        u.name,
        email:       u.email,
        role:        u.role.toUpperCase(),
        isActive:    u.isActive,
        createdAt:   u.createdAt.toISOString(),
        facultyType,   // 'Permanent'|'Visiting'|'Contractual' for faculty, null otherwise
      };
    });

    return NextResponse.json({ success: true, data, count: data.length });

  } catch (error) {
    console.error('GET /api/users error:', error);
    return NextResponse.json(
      createErrorResponse('Failed to fetch users.', 500),
      { status: 500 },
    );
  }
}