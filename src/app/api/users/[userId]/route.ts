/**
 * src/app/api/users/[userId]/route.ts
 *
 * PATCH /api/users/[userId]
 *
 * Toggles the isActive status of a user account.
 * The only permitted mutation is { isActive: boolean }.
 * Role, email, name, and password cannot be changed here.
 *
 * Safety:
 *   - Admin cannot deactivate their own account.
 *   - Only isActive is writable — all other fields are ignored.
 *
 * Authorization: ADMIN only. Enforced by middleware + x-user-role header.
 *
 * Response: { success: true, data: { userId, name, email, role, isActive } }
 */

import { NextRequest, NextResponse } from 'next/server';
import { prisma }                    from '@/lib/prisma';
import { createErrorResponse }       from '@/lib/auth';

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ userId: string }> },
): Promise<NextResponse> {
  // ── Auth ──────────────────────────────────────────────────────────────────
  const role = request.headers.get('x-user-role');
  if (role !== 'ADMIN') {
    return NextResponse.json(
      createErrorResponse('Access denied. Admin role required.', 403),
      { status: 403 },
    );
  }

  try {
    const { userId: rawUserId } = await params;
    const targetId = parseInt(rawUserId, 10);
    if (isNaN(targetId) || targetId < 1) {
      return NextResponse.json(
        createErrorResponse('userId must be a positive integer.', 400),
        { status: 400 },
      );
    }

    // ── Self-deactivation guard ───────────────────────────────────────────
    const rawCallerId = request.headers.get('x-user-id');
    const callerId    = rawCallerId ? parseInt(rawCallerId, 10) : NaN;
    if (!isNaN(callerId) && callerId === targetId) {
      return NextResponse.json(
        createErrorResponse('You cannot deactivate your own account.', 403),
        { status: 403 },
      );
    }

    // ── Parse body ────────────────────────────────────────────────────────
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        createErrorResponse('Request body must be valid JSON.', 400),
        { status: 400 },
      );
    }

    if (
      typeof body !== 'object' ||
      body === null ||
      typeof (body as Record<string, unknown>).isActive !== 'boolean'
    ) {
      return NextResponse.json(
        createErrorResponse('Body must contain { isActive: boolean }.', 400),
        { status: 400 },
      );
    }

    const { isActive } = body as { isActive: boolean };

    // ── Confirm target user exists ────────────────────────────────────────
    const existing = await prisma.user.findUnique({
      where:  { userId: targetId },
      select: { userId: true },
    });
    if (!existing) {
      return NextResponse.json(
        createErrorResponse('User not found.', 404),
        { status: 404 },
      );
    }

    // ── Apply update ──────────────────────────────────────────────────────
    const updated = await prisma.user.update({
      where:  { userId: targetId },
      data:   { isActive },
      select: {
        userId:   true,
        name:     true,
        email:    true,
        role:     true,
        isActive: true,
      },
    });

    return NextResponse.json({
      success: true,
      data: {
        userId:   updated.userId,
        name:     updated.name,
        email:    updated.email,
        role:     updated.role.toUpperCase(),
        isActive: updated.isActive,
      },
    });

  } catch (error) {
    console.error('PATCH /api/users/[userId] error:', error);
    return NextResponse.json(
      createErrorResponse('Failed to update user.', 500),
      { status: 500 },
    );
  }
}