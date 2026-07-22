console.log("LOGIN ROUTE LOADED");
import { NextRequest, NextResponse } from 'next/server';
import { prisma }                    from '@/lib/prisma';
import { verifyPassword, generateToken, createErrorResponse } from '@/lib/auth';
import { loginSchema }               from '@/lib/validation';
import { checkLoginRateLimit }       from '@/lib/rate-limiter';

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

    const ip           = getClientIp(request);
    const rateLimitKey = ip ?? `email:${String(body?.email ?? 'unknown').toLowerCase()}`;
    const allowed      = await checkLoginRateLimit(rateLimitKey);
    if (!allowed) {
      return NextResponse.json(
        createErrorResponse('Too many login attempts. Please try again after 15 minutes.', 429),
        { status: 429 },
      );
    }

    const validation = loginSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        createErrorResponse('Invalid email or password format', 400),
        { status: 400 },
      );
    }

    const { email, password } = validation.data;

    const user = await prisma.user.findUnique({
      where: { email: email.toLowerCase() },
    });

    if (!user || !user.isActive) {
      return NextResponse.json(
        createErrorResponse('Invalid credentials', 401),
        { status: 401 },
      );
    }

    const isValid = await verifyPassword(password, user.passwordHash);
    if (!isValid) {
      return NextResponse.json(
        createErrorResponse('Invalid credentials', 401),
        { status: 401 },
      );
    }

    const token = await generateToken(user.userId, user.role);

    // Set the JWT in an HttpOnly cookie so middleware can verify it
    // server-side without the client ever reading the raw token.
    // Cookie attributes match those cleared in /api/auth/logout exactly.
    const response = NextResponse.json({
      success: true,
      message: 'Login successful',
      user: {
        id:    user.userId,
        name:  user.name,
        email: user.email,
        role:  user.role.toUpperCase(),
      },
    });

    response.cookies.set('token', token, {
      httpOnly: true,
      secure:   process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge:   60 * 60 * 24, // 24 hours
      path:     '/',
    });

    return response;

  } catch (error) {
    console.error('Login error:', error);
    return NextResponse.json(
      createErrorResponse('Server error', 500),
      { status: 500 },
    );
  }
}