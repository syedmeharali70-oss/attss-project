import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { verifyPassword, generateToken, createErrorResponse } from '@/lib/auth';
import { loginSchema } from '@/lib/validation';
import { checkLoginRateLimit } from '@/lib/rate-limiter';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    // 1. Rate limit check (by IP)
    const ip = request.ip || 'unknown';
    const allowed = await checkLoginRateLimit(ip);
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

    // 3. Find user in DB (Lowercased email for consistency)
    const user = await prisma.user.findUnique({
      where: { email: email.toLowerCase() },
    });

    // Handle user activation status (Safe for camelCase or snake_case)
    const isActiveUser = user ? ((user as any).isActive ?? (user as any).is_active) : false;

    if (!user || !isActiveUser) {
      return NextResponse.json(
        createErrorResponse('Invalid credentials', 401),
        { status: 401 }
      );
    }

    // 4. 🛡️ Safe password hash extraction (Checks all possible Prisma client outputs)
    const dbPasswordHash = (user as any).passwordHash || (user as any).password_hash;

    if (!dbPasswordHash) {
      console.error("❌ Schema Error: Neither passwordHash nor password_hash found in user object:", user);
      return NextResponse.json(
        createErrorResponse('Database alignment error', 500),
        { status: 500 }
      );
    }

    // 5. Verify password (Bcrypt now safely gets a string)
    const isValid = await verifyPassword(password, dbPasswordHash);
    if (!isValid) {
      return NextResponse.json(
        createErrorResponse('Invalid credentials', 401),
        { status: 401 }
      );
    }

    // Safe fallback for user ID (Prisma uses userId or user_id for mapped primary keys)
    const finalUserId = user.userId || (user as any).user_id || (user as any).id;

    // 6. Generate session JWT token
    const token = generateToken(finalUserId, user.role);

    // 7. Return clean success payload to frontend
    return NextResponse.json({
      success: true,
      message: 'Login successful',
      token,
      user: {
        id: finalUserId,
        name: (user as any).name || '',
        email: user.email,
        //role: user.role, // lowercase as per your schema configuration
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