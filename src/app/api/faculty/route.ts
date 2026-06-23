import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { facultySchema, formatZodErrors } from '@/lib/validation';

// GET /api/faculty - List all faculty members OR filter unassigned workspace users
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const isActive = searchParams.get('isActive');
    const facultyType = searchParams.get('facultyType');
    const unassigned = searchParams.get('unassigned');

    // 🌟 Check if modal needs unassigned raw user accounts mapped with role 'FACULTY'
    if (unassigned === 'true') {
      const users = await prisma.user.findMany({
        where: {
          role: 'FACULTY',
          isActive: true,
          faculty: null // Pulls only accounts that do not have a mapped structural profile yet
        },
        select: {
          id: true,
          name: true,
          email: true
        },
        orderBy: { name: 'asc' }
      });

      return NextResponse.json({
        success: true,
        data: users
      });
    }

    // Standard structural query matrix configuration
    const where: any = {};
    if (isActive !== null) where.isActive = isActive === 'true';
    
    if (facultyType) {
      if (['PERMANENT', 'VISITING', 'CONTRACTUAL'].includes(facultyType)) {
        where.facultyType = facultyType as any;
      } else if (facultyType === 'ADJUNCT') {
        where.facultyType = 'CONTRACTUAL'; // Internal design fallback translation
      }
    }

    const faculty = await prisma.faculty.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        user: { 
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            isActive: true
          }
        },
        facultyCourses: { 
          include: {
            course: true 
          }
        },
        wishlists: true 
      }
    });

    return NextResponse.json({
      success: true,
      data: faculty,
      count: faculty.length
    });
  } catch (error) {
    console.error('Get faculty endpoint structure crash:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to parse database records layer' },
      { status: 500 }
    );
  }
}

// POST /api/faculty - Create profile node registry link
export async function POST(request: NextRequest) {
  try {
    const userRole = request.headers.get('x-user-role');
    if (userRole !== 'ADMIN') {
      return NextResponse.json(
        { success: false, message: 'Admin authentication verification required' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const validation = facultySchema.safeParse(body);
    
    if (!validation.success) {
      return NextResponse.json(
        { 
          success: false, 
          message: 'Validation failed',
          errors: formatZodErrors(validation.error)
        },
        { status: 400 }
      );
    }

    const data = validation.data;

    if (data.userId) {
      const user = await prisma.user.findUnique({
        where: { id: Number(data.userId) }
      });
      if (!user) {
        return NextResponse.json(
          { success: false, message: 'Target platform registration user not found' },
          { status: 404 }
        );
      }
    }

    if (data.employeeId) {
      const existing = await prisma.faculty.findUnique({
        where: { employeeId: data.employeeId }
      });
      if (existing) {
        return NextResponse.json(
          { success: false, message: 'Unique tracking Employee ID allocation conflict' },
          { status: 409 }
        );
      }
    }

    let targetEnumRank = data.facultyType;
    if (targetEnumRank === 'ADJUNCT') targetEnumRank = 'CONTRACTUAL';

    const faculty = await prisma.faculty.create({
      data: {
        userId: data.userId ? Number(data.userId) : null,
        employeeId: data.employeeId,
        facultyType: targetEnumRank as any,
        specialization: data.specialization || null,
        maxWeeklyHours: data.maxWeeklyHours ? Number(data.maxWeeklyHours) : 18,
      }
    });

    return NextResponse.json({
      success: true,
      message: 'Faculty architecture node instantiated successfully',
      data: faculty
    }, { status: 201 });
  } catch (error) {
    console.error('Create faculty endpoint crash:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to write record allocation data layers' },
      { status: 500 }
    );
  }
}

// PUT /api/faculty - Update operational properties
export async function PUT(request: NextRequest) {
  try {
    const userRole = request.headers.get('x-user-role');
    if (userRole !== 'ADMIN') {
      return NextResponse.json(
        { success: false, message: 'Admin rights layer checking failed' },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    
    if (!id || isNaN(parseInt(id))) {
      return NextResponse.json(
        { success: false, message: 'Valid node identification value required' },
        { status: 400 }
      );
    }

    const body = await request.json();
    const validation = facultySchema.partial().safeParse(body);
    
    if (!validation.success) {
      return NextResponse.json(
        { 
          success: false, 
          message: 'Data parsing parameters configuration error',
          errors: formatZodErrors(validation.error)
        },
        { status: 400 }
      );
    }

    const data = validation.data;
    const targetPayload: any = {};
    
    if (data.employeeId) targetPayload.employeeId = data.employeeId;
    if (data.specialization !== undefined) targetPayload.specialization = data.specialization;
    if (data.maxWeeklyHours !== undefined) targetPayload.maxWeeklyHours = Number(data.maxWeeklyHours);
    if (body.isActive !== undefined) targetPayload.isActive = body.isActive === true || body.isActive === 'true';
    
    if (data.facultyType) {
      targetPayload.facultyType = data.facultyType === 'ADJUNCT' ? 'CONTRACTUAL' : data.facultyType;
    }

    if (body.currentWeeklyHours !== undefined) {
      targetPayload.currentWeeklyHours = body.currentWeeklyHours ? Number(body.currentWeeklyHours) : 0.00;
    }

    const faculty = await prisma.faculty.update({
      where: { id: parseInt(id) },
      data: targetPayload
    });

    return NextResponse.json({
      success: true,
      message: 'Faculty updates injected successfully',
      data: faculty
    });
  } catch (error) {
    console.error('Update operation handler mutation error:', error);
    return NextResponse.json(
      { success: false, message: 'Database transactional update mutation failed' },
      { status: 500 }
    );
  }
}

// DELETE /api/faculty - Target record state deactivation (Soft Delete)
export async function DELETE(request: NextRequest) {
  try {
    const userRole = request.headers.get('x-user-role');
    if (userRole !== 'ADMIN') {
      return NextResponse.json(
        { success: false, message: 'Access denied' },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    
    if (!id || isNaN(parseInt(id))) {
      return NextResponse.json(
        { success: false, message: 'Invalid entity structural index ID parameter' },
        { status: 400 }
      );
    }

    const faculty = await prisma.faculty.update({
      where: { id: parseInt(id) },
      data: { isActive: false }
    });

    return NextResponse.json({
      success: true,
      message: 'Faculty state node marked offline successfully',
      data: faculty
    });
  } catch (error) {
    console.error('Delete mutation state mapping error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to mutate target tracking matrix flag' },
      { status: 500 }
    );
  }
}