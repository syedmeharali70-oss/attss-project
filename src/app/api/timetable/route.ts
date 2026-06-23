// import { NextRequest, NextResponse } from 'next/server';

// export async function GET() {
//   return NextResponse.json({ message: 'GET timetable' });
// }

// export async function POST(request: NextRequest) {
//   return NextResponse.json({ message: 'POST timetable' });
// }



import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { verifyToken } from '@/lib/auth'; // Safe fallback import

export async function GET(request: NextRequest) {
  try {
    // 1. Check Proxy Header first
    let userRole = request.headers.get('x-user-role');
    
    // 2. Safe Fallback: Agar proxy header nahi mila, toh Authorization header check karo
    if (!userRole) {
      const authHeader = request.headers.get('authorization');
      const token = authHeader?.startsWith('Bearer ') ? authHeader.split(' ')[1] : null;
      if (token) {
        const decoded = verifyToken(token);
        if (decoded) {
          userRole = decoded.role;
        }
      }
    }

    // Still missing? Block cleanly
    if (!userRole) {
      return NextResponse.json({ success: false, message: 'Authentication required' }, { status: 401 });
    }

    const timetable = await prisma.timetable.findMany({
      where: { isActive: true },
      include: {
        section: true,
        course: true,
        room: true,
        faculty: {
          include: {
            user: { select: { name: true } }
          }
        }
      },
      orderBy: [
        { dayOfWeek: 'asc' },
        { startTime: 'asc' }
      ]
    });

    return NextResponse.json({ success: true, data: timetable });
  } catch (error) {
    console.error("Fetch timetable route error:", error);
    return NextResponse.json({ success: false, message: 'Failed to fetch tracking matrix' }, { status: 500 });
  }
}