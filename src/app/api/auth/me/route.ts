/**
 * src/app/api/auth/me/route.ts
 *
 * GET /api/auth/me
 *
 * Returns the currently authenticated user's identity.
 *
 * Authentication flow:
 *   Middleware verifies the HttpOnly cookie, then injects the
 *   authenticated userId into the x-user-id request header before
 *   this handler runs. This route reads that header, fetches the
 *   current user record from the database, and returns it.
 *
 * Used by:
 *   - dashboard_layout.tsx (Phase 2 Step 6) to replace the
 *     localStorage.token check with a server-verified session check.
 *
 * Response shape matches the login route's user object so callers
 * can treat both responses identically.
 *
 * Authorization:
 *   Covered by '/api/auth/me' NOT being in publicRoutes.
 *   Middleware handles cookie verification and injects x-user-id.
 *   This handler only needs to look up the user and confirm isActive.
 */

import { NextRequest, NextResponse } from 'next/server';
import { prisma }                    from '@/lib/prisma';
import { createErrorResponse }       from '@/lib/auth';

export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    // ── 1. Extract authenticated userId from middleware-injected header ──
    const rawUserId = request.headers.get('x-user-id');
    const userId    = rawUserId ? parseInt(rawUserId, 10) : NaN;

    if (!rawUserId || isNaN(userId)) {
      return NextResponse.json(
        createErrorResponse('Authentication required', 401),
        { status: 401 },
      );
    }

    // ── 2. Fetch current user from database ──────────────────────────────
    const user = await prisma.user.findUnique({
      where:  { userId },
      select: {
        userId:   true,
        name:     true,
        email:    true,
        role:     true,
        isActive: true,
      },
    });

    // ── 3. Guard: user must exist and be active ──────────────────────────
    // A valid JWT for a deactivated account should not grant access.
    if (!user || !user.isActive) {
      return NextResponse.json(
        createErrorResponse('User not found or account is inactive', 401),
        { status: 401 },
      );
    }

    // ── 4. Return user identity in the same shape as the login route ─────
    return NextResponse.json({
      success: true,
      user: {
        id:    user.userId,
        name:  user.name,
        email: user.email,
        role:  user.role.toUpperCase(),
      },
    });

  } catch (error) {
    console.error('GET /api/auth/me error:', error);
    return NextResponse.json(
      createErrorResponse('Server error', 500),
      { status: 500 },
    );
  }
}