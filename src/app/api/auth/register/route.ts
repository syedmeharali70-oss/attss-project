import { NextRequest, NextResponse }       from 'next/server';
import { prisma }                          from '@/lib/prisma';
import { verifyToken, hashPassword,
         createErrorResponse }             from '@/lib/auth';
import { registerSchema, formatZodErrors } from '@/lib/validation';

export async function POST(request: NextRequest): Promise<NextResponse> {
  // ── Admin auth guard ────────────────────────────────────────────────────
  const authHeader = request.headers.get('authorization');
  const token      = authHeader?.startsWith('Bearer ') ? authHeader.split(' ')[1] : null;

  if (!token) {
    return NextResponse.json(createErrorResponse('Authentication required.', 401), { status: 401 });
  }

  // verifyToken is async — must be awaited
  const decoded = await verifyToken(token);
  if (!decoded || decoded.role.toLowerCase() !== 'admin') {
    return NextResponse.json(
      createErrorResponse('Access denied. Admin role required.', 403),
      { status: 403 },
    );
  }

  // ── Validate request body ───────────────────────────────────────────────
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      createErrorResponse('Request body must be valid JSON.', 400),
      { status: 400 },
    );
  }

  const parsed = registerSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, message: 'Validation failed', errors: formatZodErrors(parsed.error) },
      { status: 400 },
    );
  }

  const { name, email, password, role } = parsed.data;

  try {
    // ── Check for duplicate email ─────────────────────────────────────────
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return NextResponse.json(
        createErrorResponse('A user with this email address already exists.', 409),
        { status: 409 },
      );
    }

    // ── Create user ───────────────────────────────────────────────────────
    const hashedPassword = await hashPassword(password);
    const newUser = await prisma.user.create({
      data: {
        name,                           // required — was missing from original
        email,
        passwordHash:  hashedPassword,  // correct Prisma field name
        role:          role.toLowerCase() as 'admin' | 'faculty' | 'student',
        isActive:      true,
      },
      select: {
        userId:    true,
        name:      true,
        email:     true,
        role:      true,
        createdAt: true,
      },
    });

    return NextResponse.json({ success: true, data: newUser }, { status: 201 });

  } catch (error) {
    console.error('POST /api/auth/register error:', error);
    return NextResponse.json(
      createErrorResponse('Failed to register user.', 500),
      { status: 500 },
    );
  }
}