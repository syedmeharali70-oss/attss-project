import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { hashPassword } from '@/lib/auth';

export async function POST() {
  try {
    const hashedPassword = await hashPassword('password123');

    const users = await prisma.$transaction([
      prisma.user.create({
        data: {
          name: 'System Admin',
          email: 'admin@university.edu',
          password: hashedPassword,
          role: 'ADMIN',
        },
      }),
      prisma.user.create({
        data: {
          name: 'Faculty User',
          email: 'faculty@university.edu',
          password: hashedPassword,
          role: 'FACULTY',
        },
      }),
      prisma.user.create({
        data: {
          name: 'Student User',
          email: 'student@university.edu',
          password: hashedPassword,
          role: 'STUDENT',
        },
      }),
    ]);

    return NextResponse.json({
      success: true,
      message: 'Seed data created successfully',
      users: users.map(u => ({
        id: u.id,
        name: u.name,
        email: u.email,
        role: u.role,
      })),
    });
  } catch (error) {
    console.error('Seed error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to create seed data' },
      { status: 500 }
    );
  }
}