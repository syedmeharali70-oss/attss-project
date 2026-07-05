import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { verifyPassword, generateToken, createErrorResponse } from '@/lib/auth';
import { loginSchema } from '@/lib/validation';
import { checkLoginRateLimit } from '@/lib/rate-limiter';

/**
 * Extract the client IP from proxy headers.
 *
 * `request.ip` was removed from NextRequest — it was only ever populated on
 * Vercel's infrastructure. The portable, version-stable approach (valid for
 * Next 16.2.6) is to read `x-forwarded-for` (a comma-separated proxy chain
 * whose first entry is the original client), falling back to `x-real-ip`.
 *
 * Returning `null` when no header is present is deliberate: it lets the caller
 * decide how to handle an un-identifiable client, rather than silently keying
 * every such request under one shared bucket.
 */
function getClientIp(request: NextRequest): string | null {
  const forwardedFor = request.headers.get('x-forwarded-for');
  if (forwardedFor) {
    const first = forwardedFor.split(',')[0]?.trim();
    if (first) return first;
  }

  const realIp = request.headers.get('x-real-ip');
  if (realIp) return realIp.trim();

  return null;
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    // 1. Rate limit check (by client IP).
    //    If the IP cannot be determined, fall back to a per-email key so we
    //    still throttle credential-stuffing against a single account, rather
    //    than collapsing all unknown-IP traffic into one global bucket.
    const ip = getClientIp(request);
    const rateLimitKey = ip ?? `email:${String(body?.email ?? 'unknown').toLowerCase()}`;
    const allowed = await checkLoginRateLimit(rateLimitKey);
    if (!allowed) {
      return NextResponse.json(
        createErrorResponse('Too many login attempts. Please try again after 15 minutes.', 429),
        { status: 429 }
      );
    }

    // 2. Validate input format using Zod schema
    const validation = loginSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        createErrorResponse('Invalid email or password format', 400),
        { status: 400 }
      );
    }

    const { email, password } = validation.data;

    // 3. Find user in DB (lowercased email for consistency)
    const user = await prisma.user.findUnique({
      where: { email: email.toLowerCase() },
    });

    // 4. Reject unknown or deactivated accounts with an identical generic
    //    message, so the response never reveals which case occurred.
    if (!user || !user.isActive) {
      return NextResponse.json(
        createErrorResponse('Invalid credentials', 401),
        { status: 401 }
      );
    }

    // 5. Verify password
    const isValid = await verifyPassword(password, user.passwordHash);
    if (!isValid) {
      return NextResponse.json(
        createErrorResponse('Invalid credentials', 401),
        { status: 401 }
      );
    }

    // 6. Generate session JWT token
    const token = await generateToken(user.userId, user.role);

    // 7. Return clean success payload to frontend.
    //    role is upper-cased at the API boundary for the frontend; the DB and
    //    middleware continue to use the lowercase enum value. (Casing will be
    //    standardised in the Auth & RBAC phase — left as-is here intentionally.)
    return NextResponse.json({
      success: true,
      message: 'Login successful',
      token,
      user: {
        id: user.userId,
        name: user.name,
        email: user.email,
        role: user.role.toUpperCase(),
      },
    });
  } catch (error) {
    console.error('Login error:', error);
    return NextResponse.json(
      createErrorResponse('Server error', 500),
      { status: 500 }
    );
  }
}

console.log("LOGIN SECRET:", process.env.JWT_SECRET);