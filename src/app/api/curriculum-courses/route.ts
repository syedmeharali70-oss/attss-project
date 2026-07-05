import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  curriculumCourseSchema,
  curriculumCourseUpdateSchema,
  formatZodErrors,
} from '@/lib/validation';

// GET /api/curriculum-courses
// Supports: ?curriculumId=1  ?courseId=1  ?semesterNumber=3
// At least one filter should be provided for meaningful results.
// The generator queries by curriculumId; the admin UI queries by curriculumId.
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const curriculumId   = searchParams.get('curriculumId');
    const courseId       = searchParams.get('courseId');
    const semesterNumber = searchParams.get('semesterNumber');

    const where: Record<string, unknown> = {};
    if (curriculumId)   where.curriculumId   = parseInt(curriculumId, 10);
    if (courseId)       where.courseId       = parseInt(courseId, 10);
    if (semesterNumber) where.semesterNumber = parseInt(semesterNumber, 10);

    const mappings = await prisma.curriculumCourse.findMany({
      where,
      orderBy: [{ semesterNumber: 'asc' }, { courseId: 'asc' }],
      include: {
        curriculum: {
          select: {
            curriculumId:  true,
            versionLabel:  true,
            program: { select: { programId: true, name: true, code: true } },
          },
        },
        course: {
          select: {
            courseId:              true,
            code:                  true,
            name:                  true,
            courseType:            true,
            creditTheory:          true,
            creditLab:             true,
            maxStudentsPerSession: true,
            requiredEquipment:     true,
            isActive:              true,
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
    console.error('Get curriculum courses error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to fetch curriculum courses' },
      { status: 500 }
    );
  }
}

// POST /api/curriculum-courses
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    const validation = curriculumCourseSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(validation.error) },
        { status: 400 }
      );
    }

    const data = validation.data;

    // Verify curriculum exists and fetch program for totalSemesters check
    const curriculum = await prisma.curriculum.findUnique({
      where: { curriculumId: data.curriculumId },
      include: { program: { select: { totalSemesters: true } } },
    });
    if (!curriculum) {
      return NextResponse.json(
        { success: false, message: 'Curriculum not found' },
        { status: 404 }
      );
    }

    // semesterNumber must not exceed program's totalSemesters
    if (data.semesterNumber > curriculum.program.totalSemesters) {
      return NextResponse.json(
        {
          success: false,
          message: `Semester number ${data.semesterNumber} exceeds this program's total semesters (${curriculum.program.totalSemesters})`,
        },
        { status: 400 }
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
        { success: false, message: 'Cannot add an inactive course to a curriculum' },
        { status: 409 }
      );
    }

    try {
      const mapping = await prisma.curriculumCourse.create({
        data: {
          curriculumId:   data.curriculumId,
          courseId:       data.courseId,
          semesterNumber: data.semesterNumber,
          isElective:     data.isElective,
        },
        include: {
          course: {
            select: {
              courseId: true, code: true, name: true,
              courseType: true, creditTheory: true, creditLab: true,
              isActive: true,
            },
          },
        },
      });

      return NextResponse.json(
        { success: true, message: 'Course added to curriculum successfully', data: mapping },
        { status: 201 }
      );
    } catch (e: any) {
      // P2002 = unique constraint violation (composite PK collision)
      if (e?.code === 'P2002') {
        return NextResponse.json(
          { success: false, message: 'This course is already mapped to this curriculum' },
          { status: 409 }
        );
      }
      throw e;
    }
  } catch (error) {
    console.error('Create curriculum course error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to add course to curriculum' },
      { status: 500 }
    );
  }
}

// PUT /api/curriculum-courses?curriculumId=X&courseId=Y
// Only semesterNumber and isElective can be updated.
// PK fields (curriculumId, courseId) are immutable on PUT.
export async function PUT(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const curriculumIdParam = searchParams.get('curriculumId');
    const courseIdParam     = searchParams.get('courseId');

    if (
      !curriculumIdParam || isNaN(parseInt(curriculumIdParam, 10)) ||
      !courseIdParam     || isNaN(parseInt(courseIdParam, 10))
    ) {
      return NextResponse.json(
        { success: false, message: 'Valid curriculumId and courseId are required' },
        { status: 400 }
      );
    }

    const curriculumId = parseInt(curriculumIdParam, 10);
    const courseId     = parseInt(courseIdParam, 10);

    const existing = await prisma.curriculumCourse.findUnique({
      where: { curriculumId_courseId: { curriculumId, courseId } },
      include: {
        curriculum: {
          include: { program: { select: { totalSemesters: true } } },
        },
      },
    });
    if (!existing) {
      return NextResponse.json(
        { success: false, message: 'Curriculum course mapping not found' },
        { status: 404 }
      );
    }

    const body = await request.json();
    const validation = curriculumCourseUpdateSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(validation.error) },
        { status: 400 }
      );
    }

    const data = validation.data;

    // semesterNumber must not exceed program's totalSemesters if changing
    if (
      data.semesterNumber !== undefined &&
      data.semesterNumber > existing.curriculum.program.totalSemesters
    ) {
      return NextResponse.json(
        {
          success: false,
          message: `Semester number ${data.semesterNumber} exceeds this program's total semesters (${existing.curriculum.program.totalSemesters})`,
        },
        { status: 400 }
      );
    }

    const mapping = await prisma.curriculumCourse.update({
      where: { curriculumId_courseId: { curriculumId, courseId } },
      data: {
        ...(data.semesterNumber !== undefined && { semesterNumber: data.semesterNumber }),
        ...(data.isElective     !== undefined && { isElective:     data.isElective }),
      },
      include: {
        course: {
          select: {
            courseId: true, code: true, name: true,
            courseType: true, creditTheory: true, creditLab: true,
            isActive: true,
          },
        },
      },
    });

    return NextResponse.json({
      success: true,
      message: 'Curriculum course updated successfully',
      data:    mapping,
    });
  } catch (error) {
    console.error('Update curriculum course error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to update curriculum course' },
      { status: 500 }
    );
  }
}

// DELETE /api/curriculum-courses?curriculumId=X&courseId=Y
export async function DELETE(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const curriculumIdParam = searchParams.get('curriculumId');
    const courseIdParam     = searchParams.get('courseId');

    if (
      !curriculumIdParam || isNaN(parseInt(curriculumIdParam, 10)) ||
      !courseIdParam     || isNaN(parseInt(courseIdParam, 10))
    ) {
      return NextResponse.json(
        { success: false, message: 'Valid curriculumId and courseId are required' },
        { status: 400 }
      );
    }

    const curriculumId = parseInt(curriculumIdParam, 10);
    const courseId     = parseInt(courseIdParam, 10);

    const existing = await prisma.curriculumCourse.findUnique({
      where: { curriculumId_courseId: { curriculumId, courseId } },
    });
    if (!existing) {
      return NextResponse.json(
        { success: false, message: 'Curriculum course mapping not found' },
        { status: 404 }
      );
    }

    // Guard: block deletion if timetable entries exist for this course
    // in any section belonging to this curriculum. No FK prevents this at
    // the DB level, but removing the mapping would orphan those entries.
    const timetableEntry = await prisma.timetableEntry.findFirst({
      where: {
        courseId,
        section: { curriculumId },
      },
    });
    if (timetableEntry) {
      return NextResponse.json(
        {
          success: false,
          message: 'Cannot remove course: timetable entries exist for this course in sections belonging to this curriculum.',
        },
        { status: 409 }
      );
    }

    await prisma.curriculumCourse.delete({
      where: { curriculumId_courseId: { curriculumId, courseId } },
    });

    return NextResponse.json({
      success: true,
      message: 'Course removed from curriculum successfully',
    });
  } catch (error) {
    console.error('Delete curriculum course error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to remove course from curriculum' },
      { status: 500 }
    );
  }
}