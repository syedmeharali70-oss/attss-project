import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { hashPassword, verifyToken, createErrorResponse } from '@/lib/auth';

export async function POST(request: Request) {
  try {
    const authHeader = request.headers.get('authorization');
    const token = authHeader?.startsWith('Bearer ') ? authHeader.split(' ')[1] : null;
    
    if (!token) {
      return NextResponse.json(createErrorResponse('Authorization credentials missing', 401), { status: 401 });
    }

    const decoded = verifyToken(token);
    if (!decoded || decoded.role.toLowerCase() !== 'admin') {
      return NextResponse.json(createErrorResponse('Access denied. Admin role required.', 403), { status: 403 });
    }

    const { email, password, role } = await request.json();

    if (!email || !password || !role) {
      return NextResponse.json({ success: false, message: 'Missing required fields.' }, { status: 400 });
    }

    // Check if email already exists
    const existing = await prisma.user.findUnique({
      where: { email },
    });

    if (existing) {
      return NextResponse.json({ success: false, message: 'This email is already registered' }, { status: 409 });
    }

    const hashedPassword = await hashPassword(password);

    // Exact direct insert into your verified table structure
    const newUser = await prisma.user.create({
      data: {
        email: email,
        passwordHash: hashedPassword,
        role: role.toLowerCase(), // Matches 'admin' | 'faculty' | 'student'
        isActive: true,
      },
    });

    return NextResponse.json({
      success: true,
      message: 'Account successfully initialized.',
      user: { id: newUser.userId, email: newUser.email, role: newUser.role }
    });

  } catch (error: any) {
    console.error('Registration pipeline failure:', error);
    return NextResponse.json(
      { success: false, message: `Database Error: ${error.message || 'Internal failure'}` },
      { status: 500 }
    );
  }
}