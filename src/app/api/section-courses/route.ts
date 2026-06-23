import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

// Helper: Check if user is authenticated (Internal Portal Protection)
function isAuthenticated(request: NextRequest): boolean {
  const userRole = request.headers.get('x-user-role');
  return userRole === 'ADMIN' || userRole === 'FACULTY' || userRole === 'STUDENT';
}

// Helper: Verify Admin Access
function isAdmin(request: NextRequest): boolean {
  const userRole = request.headers.get('x-user-role');
  return userRole === 'ADMIN';
}

// GET /api/section-courses - List all mappings
export async function GET(request: NextRequest) {
  try {
    // 🛡️ Secure internal route
    if (!isAuthenticated(request)) {
      return NextResponse.json(
        { success: false, message: 'Authentication required' },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);
    const sectionId = searchParams.get('sectionId');
    const courseId = searchParams.get('courseId');

    const where: any = {};
    if (sectionId) where.sectionId = parseInt(sectionId);
    if (courseId) where.courseId = parseInt(courseId);

    const mappings = await prisma.sectionCourse.findMany({
      where,
      include: {
        section: true, // Singular relation mapping
        course: true,  // Singular relation mapping
        faculty: {
          include: {
            user: {    // Singular relation mapping
              select: { name: true, email: true }
            }
          }
        }
      }
    });

    return NextResponse.json({
      success: true,
      data: mappings,
      count: mappings.length
    });
  } catch (error) {
    console.error('Get section-courses error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to fetch mappings' },
      { status: 500 }
    );
  }
}

// POST /api/section-courses - Create mapping
export async function POST(request: NextRequest) {
  try {
    if (!isAdmin(request)) {
      return NextResponse.json(
        { success: false, message: 'Admin access required' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const { sectionId, courseId, assignedFacultyId, weeklyTheorySlotsNeeded, weeklyLabSlotsNeeded } = body;

    if (!sectionId || !courseId) {
      return NextResponse.json(
        { success: false, message: 'Section ID and Course ID required' },
        { status: 400 }
      );
    }

    // Check section exists (Singular Model)
    const section = await prisma.section.findUnique({
      where: { id: parseInt(sectionId) }
    });
    if (!section) {
      return NextResponse.json(
        { success: false, message: 'Section not found' },
        { status: 404 }
      );
    }

    // Check course exists (Singular Model)
    const course = await prisma.course.findUnique({
      where: { id: parseInt(courseId) }
    });
    if (!course) {
      return NextResponse.json(
        { success: false, message: 'Course not found' },
        { status: 404 }
      );
    }

    // Check faculty if provided
    if (assignedFacultyId) {
      const faculty = await prisma.faculty.findUnique({
        where: { id: parseInt(assignedFacultyId) }
      });
      if (!faculty) {
        return NextResponse.json(
          { success: false, message: 'Faculty not found' },
          { status: 404 }
        );
      }
    }

    // Duplicate Assignment Prevention Loop
    const existingMapping = await prisma.sectionCourse.findFirst({
      where: {
        sectionId: parseInt(sectionId),
        courseId: parseInt(courseId)
      }
    });

    if (existingMapping) {
      return NextResponse.json(
        { success: false, message: 'This course is already assigned to this section' },
        { status: 409 }
      );
    }

    const mapping = await prisma.sectionCourse.create({
      data: {
        sectionId: parseInt(sectionId),
        courseId: parseInt(courseId),
        assignedFacultyId: assignedFacultyId ? parseInt(assignedFacultyId) : null,
        weeklyTheorySlotsNeeded: weeklyTheorySlotsNeeded || 0,
        weeklyLabSlotsNeeded: weeklyLabSlotsNeeded || 0,
      }
    });

    return NextResponse.json({
      success: true,
      message: 'Section-Course mapping created successfully',
      data: mapping
    }, { status: 201 });
  } catch (error) {
    console.error('Create section-course error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to create mapping' },
      { status: 500 }
    );
  }
}

// PUT /api/section-courses - Update mapping
export async function PUT(request: NextRequest) {
  try {
    if (!isAdmin(request)) {
      return NextResponse.json(
        { success: false, message: 'Admin access required' },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    
    if (!id || isNaN(parseInt(id))) {
      return NextResponse.json(
        { success: false, message: 'Valid Mapping ID required' },
        { status: 400 }
      );
    }

    const existingMapping = await prisma.sectionCourse.findUnique({
      where: { id: parseInt(id) }
    });

    if (!existingMapping) {
      return NextResponse.json(
        { success: false, message: 'Mapping not found' },
        { status: 404 }
      );
    }

    const body = await request.json();

    const mapping = await prisma.sectionCourse.update({
      where: { id: parseInt(id) },
      data: {
        ...(body.assignedFacultyId !== undefined && { assignedFacultyId: body.assignedFacultyId ? parseInt(body.assignedFacultyId) : null }),
        ...(body.weeklyTheorySlotsNeeded !== undefined && { weeklyTheorySlotsNeeded: parseInt(body.weeklyTheorySlotsNeeded) }),
        ...(body.weeklyLabSlotsNeeded !== undefined && { weeklyLabSlotsNeeded: parseInt(body.weeklyLabSlotsNeeded) }),
        ...(body.isAssigned !== undefined && { isAssigned: body.isAssigned }),
      }
    });

    return NextResponse.json({
      success: true,
      message: 'Mapping updated successfully',
      data: mapping
    });
  } catch (error) {
    console.error('Update section-course error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to update mapping' },
      { status: 500 }
    );
  }
}

// DELETE /api/section-courses - Remove mapping
export async function DELETE(request: NextRequest) {
  try {
    if (!isAdmin(request)) {
      return NextResponse.json(
        { success: false, message: 'Admin access required' },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    
    if (!id || isNaN(parseInt(id))) {
      return NextResponse.json(
        { success: false, message: 'Valid Mapping ID required' },
        { status: 400 }
      );
    }

    const existingMapping = await prisma.sectionCourse.findUnique({
      where: { id: parseInt(id) }
    });

    if (!existingMapping) {
      return NextResponse.json(
        { success: false, message: 'Mapping not found' },
        { status: 404 }
      );
    }

    await prisma.sectionCourse.delete({
      where: { id: parseInt(id) }
    });

    return NextResponse.json({
      success: true,
      message: 'Mapping deleted successfully'
    });
  } catch (error) {
    console.error('Delete section-course error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to delete mapping' },
      { status: 500 }
    );
  }
}