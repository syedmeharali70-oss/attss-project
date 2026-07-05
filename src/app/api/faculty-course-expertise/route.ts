import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { facultyCourseExpertiseSchema, formatZodErrors } from '@/lib/validation';

// ==========================================
// 🔍 GET /api/faculty-course-expertise
// Supports Filters: ?facultyId=1 &courseId=1
// ==========================================
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const facultyIdParam = searchParams.get('facultyId');
    const courseIdParam  = searchParams.get('courseId');

    const where: Record<string, unknown> = {};

    if (facultyIdParam !== null) {
      const parsed = parseInt(facultyIdParam, 10);
      if (isNaN(parsed) || parsed <= 0) {
        return NextResponse.json(
          { success: false, message: 'facultyId must be a positive integer' },
          { status: 400 }
        );
      }
      where.facultyId = parsed;
    }

    if (courseIdParam !== null) {
      const parsed = parseInt(courseIdParam, 10);
      if (isNaN(parsed) || parsed <= 0) {
        return NextResponse.json(
          { success: false, message: 'courseId must be a positive integer' },
          { status: 400 }
        );
      }
      where.courseId = parsed;
    }

    // Fetch mappings with deterministic ordering
    const mappings = await prisma.facultyCourseExpertise.findMany({
      where,
      orderBy: { course: { code: 'asc' } },   // Deterministic ordering by course code
      include: {
        faculty: {
          select: { facultyId: true, employeeCode: true, fullName: true, isActive: true },
        },
        course: {
          select: {
            courseId: true, code: true, name: true,
            courseType: true, creditTheory: true, creditLab: true, isActive: true,
          },
        },
      },
    });

    return NextResponse.json({
      success: true,
      data:    mappings,
      count:   mappings.length,
    });
  } catch (error) {
    console.error('Get faculty course expertise error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to fetch faculty course expertise' },
      { status: 500 }
    );
  }
}

// ==========================================
// ➕ POST /api/faculty-course-expertise
// ==========================================
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    const validation = facultyCourseExpertiseSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(validation.error) },
        { status: 400 }
      );
    }

    const data = validation.data;

    // Verify faculty exists and is active
    const faculty = await prisma.faculty.findUnique({
      where: { facultyId: data.facultyId },
    });
    if (!faculty) {
      return NextResponse.json(
        { success: false, message: 'Faculty member not found' },
        { status: 404 }
      );
    }
    if (!faculty.isActive) {
      return NextResponse.json(
        { success: false, message: 'Cannot add course expertise for an inactive faculty member' },
        { status: 409 }
      );
    }

    // Verify course exists and is active
    const course = await prisma.course.findUnique({
      where: { courseId: data.courseId },
    });
    if (!course) {
      return NextResponse.json(
        { success: false, message: 'Course not found' },
        { status: 404 }
      );
    }
    if (!course.isActive) {
      return NextResponse.json(
        { success: false, message: 'Cannot add expertise for an inactive course' },
        { status: 409 }
      );
    }

    try {
      const mapping = await prisma.facultyCourseExpertise.create({
        data: {
          facultyId: data.facultyId,
          courseId:  data.courseId,
        },
        include: {
          course: {
            select: { courseId: true, code: true, name: true, courseType: true, isActive: true },
          },
        },
      });

      return NextResponse.json(
        { success: true, message: 'Course expertise added successfully', data: mapping },
        { status: 201 }
      );
    } catch (e: any) {
      if (e?.code === 'P2002') {
        return NextResponse.json(
          { success: false, message: 'This faculty member already has expertise recorded for this course' },
          { status: 409 }
        );
      }
      throw e;
    }
  } catch (error) {
    console.error('Create faculty course expertise error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to add course expertise' },
      { status: 500 }
    );
  }
}

// ==========================================
// ❌ DELETE /api/faculty-course-expertise?facultyId=X&courseId=Y
// Refined to narrow guard checks only on 'published' scheduling sessions.
// ==========================================
export async function DELETE(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const facultyIdParam = searchParams.get('facultyId');
    const courseIdParam  = searchParams.get('courseId');

    const facultyId = facultyIdParam !== null ? parseInt(facultyIdParam, 10) : NaN;
    const courseId  = courseIdParam  !== null ? parseInt(courseIdParam, 10)  : NaN;

    // Matches GET's validation exactly: reject NaN AND non-positive values.
    if (isNaN(facultyId) || facultyId <= 0 || isNaN(courseId) || courseId <= 0) {
      return NextResponse.json(
        { success: false, message: 'Valid facultyId and courseId are required' },
        { status: 400 }
      );
    }

    const existing = await prisma.facultyCourseExpertise.findUnique({
      where: { facultyId_courseId: { facultyId, courseId } },
    });
    if (!existing) {
      return NextResponse.json(
        { success: false, message: 'Course expertise mapping not found' },
        { status: 404 }
      );
    }

    // Guard narrowed to PUBLISHED sessions only. A 'pending' or 'running'
    // session is still a draft generation run — the generator hasn't
    // committed to this faculty member in any binding sense, so it should
    // not block expertise removal. 'completed' (unpublished) and 'failed'
    // sessions are historical/comparison data, not live commitments.
    // Only 'published' represents the institution's actual live timetable.
    const liveAssignment = await prisma.sectionCourseAssignment.findFirst({
      where: {
        facultyId,
        courseId,
        session: { status: 'published' },
      },
    });
    if (liveAssignment) {
      return NextResponse.json(
        {
          success: false,
          message: 'Cannot remove this expertise: the faculty member is assigned to teach this course in a published timetable.',
        },
        { status: 409 }
      );
    }

    await prisma.facultyCourseExpertise.delete({
      where: { facultyId_courseId: { facultyId, courseId } },
    });

    return NextResponse.json({
      success: true,
      message: 'Course expertise removed successfully',
    });
  } catch (error) {
    console.error('Delete faculty course expertise error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to remove course expertise' },
      { status: 500 }
    );
  }
}