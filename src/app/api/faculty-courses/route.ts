import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

// Helper: Check if user is authenticated (Internal System Shield)
function isAuthenticated(request: NextRequest): boolean {
  const userRole = request.headers.get('x-user-role');
  return userRole === 'ADMIN' || userRole === 'FACULTY' || userRole === 'STUDENT';
}

// Helper: Verify Admin Role
function isAdmin(request: NextRequest): boolean {
  const userRole = request.headers.get('x-user-role');
  return userRole === 'ADMIN';
}

// GET /api/faculty-courses - List all mappings
export async function GET(request: NextRequest) {
  try {
    // 🛡️ Secure internal route from unauthenticated users
    if (!isAuthenticated(request)) {
      return NextResponse.json(
        { success: false, message: 'Authentication required' },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);
    const facultyId = searchParams.get('facultyId');
    const courseId = searchParams.get('courseId');

    const where: any = {};
    if (facultyId) where.facultyId = parseInt(facultyId);
    if (courseId) where.courseId = parseInt(courseId);

    // Mapped to singular 'facultyCourse'
    const mappings = await prisma.facultyCourse.findMany({
      where,
      include: {
        faculty: {
          include: {
            user: { // Relation is singular 'user'
              select: { name: true, email: true }
            }
          }
        },
        course: true // Relation is singular 'course'
      }
    });

    return NextResponse.json({
      success: true,
      data: mappings,
      count: mappings.length
    });
  } catch (error) {
    console.error('Get faculty-courses error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to fetch mappings' },
      { status: 500 }
    );
  }
}

// POST /api/faculty-courses - Create mapping
export async function POST(request: NextRequest) {
  try {
    if (!isAdmin(request)) {
      return NextResponse.json(
        { success: false, message: 'Admin access required' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const { facultyId, courseId, competencyLevel, isPreferred } = body;

    if (!facultyId || !courseId) {
      return NextResponse.json(
        { success: false, message: 'Faculty ID and Course ID required' },
        { status: 400 }
      );
    }

    // Check faculty exists
    const faculty = await prisma.faculty.findUnique({
      where: { id: parseInt(facultyId) }
    });
    if (!faculty) {
      return NextResponse.json(
        { success: false, message: 'Faculty not found' },
        { status: 404 }
      );
    }

    // Check course exists (Model is singular 'course')
    const course = await prisma.course.findUnique({
      where: { id: parseInt(courseId) }
    });
    if (!course) {
      return NextResponse.json(
        { success: false, message: 'Course not found' },
        { status: 404 }
      );
    }

    // Check if the duplicate mapping already exists to prevent unique constraint crashes
    const existingMapping = await prisma.facultyCourse.findFirst({
      where: {
        facultyId: parseInt(facultyId),
        courseId: parseInt(courseId)
      }
    });

    if (existingMapping) {
      return NextResponse.json(
        { success: false, message: 'This course is already mapped to the faculty' },
        { status: 409 }
      );
    }

    const mapping = await prisma.facultyCourse.create({
      data: {
        facultyId: parseInt(facultyId),
        courseId: parseInt(courseId),
        competencyLevel: competencyLevel || 'PROFICIENT',
        isPreferred: isPreferred || false,
      }
    });

    return NextResponse.json({
      success: true,
      message: 'Faculty-Course mapping created successfully',
      data: mapping
    }, { status: 201 });
  } catch (error) {
    console.error('Create faculty-course error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to create mapping' },
      { status: 500 }
    );
  }
}

// DELETE /api/faculty-courses - Remove mapping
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

    const existingMapping = await prisma.facultyCourse.findUnique({
      where: { id: parseInt(id) }
    });

    if (!existingMapping) {
      return NextResponse.json(
        { status: 404, success: false, message: 'Mapping assignment not found' }
      );
    }

    await prisma.facultyCourse.delete({
      where: { id: parseInt(id) }
    });

    return NextResponse.json({
      success: true,
      message: 'Mapping deleted successfully'
    });
  } catch (error) {
    console.error('Delete faculty-course error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to delete mapping' },
      { status: 500 }
    );
  }
}