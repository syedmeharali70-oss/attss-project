import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { courseSchema, courseUpdateSchema, formatZodErrors } from '@/lib/validation';

// ==========================================
// 🔍 GET /api/courses
// Optional Filters: ?departmentId=1 &courseType=hybrid &isActive=true
// ==========================================
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const departmentId = searchParams.get('departmentId');
    const courseType   = searchParams.get('courseType');
    const isActive     = searchParams.get('isActive');

    const where: Record<string, unknown> = {};
    if (departmentId) where.departmentId = parseInt(departmentId, 10);
    if (courseType)   where.courseType   = courseType;
    if (isActive !== null) where.isActive = isActive === 'true';

    const courses = await prisma.course.findMany({
      where,
      orderBy: [{ departmentId: 'asc' }, { code: 'asc' }],
      include: {
        department: { select: { departmentId: true, name: true, code: true } },
        _count: {
          select: {
            curriculumCourses:        true,
            facultyExpertise:         true,
            timetableEntries:         true,
            sectionCourseAssignments: true,
            prerequisites:            true,
            prerequisiteFor:          true,
          },
        },
      },
    });

    return NextResponse.json({
      success: true,
      data:    courses,
      count:   courses.length,
    });
  } catch (error) {
    console.error('Get courses error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to fetch courses' },
      { status: 500 }
    );
  }
}

// ==========================================
// ➕ POST /api/courses
// ==========================================
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    const validation = courseSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(validation.error) },
        { status: 400 }
      );
    }

    const data = validation.data;

    // Verify department exists
    const department = await prisma.department.findUnique({
      where: { departmentId: data.departmentId },
    });
    if (!department) {
      return NextResponse.json(
        { success: false, message: 'Department not found' },
        { status: 404 }
      );
    }

    // Code is unique constraint check
    const existing = await prisma.course.findUnique({ where: { code: data.code } });
    if (existing) {
      return NextResponse.json(
        { success: false, message: 'Course code already exists' },
        { status: 409 }
      );
    }

    const course = await prisma.course.create({
      data: {
        departmentId:          data.departmentId,
        code:                  data.code,
        name:                  data.name,
        creditTheory:          data.creditTheory,
        creditLab:             data.creditLab,
        courseType:            data.courseType,
        maxStudentsPerSession: data.maxStudentsPerSession,
        ...(data.requiredEquipment != null && { requiredEquipment: data.requiredEquipment }),
      },
      include: {
        department: { select: { departmentId: true, name: true, code: true } },
      },
    });

    return NextResponse.json(
      { success: true, message: 'Course created successfully', data: course },
      { status: 201 }
    );
  } catch (error) {
    console.error('Create course error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to create course' },
      { status: 500 }
    );
  }
}

// ==========================================
// 🔄 PUT /api/courses?id= (Updated Invariant Validation)
// ==========================================
export async function PUT(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id || isNaN(parseInt(id, 10))) {
      return NextResponse.json(
        { success: false, message: 'Valid Course ID required' },
        { status: 400 }
      );
    }

    const courseId = parseInt(id, 10);

    const existing = await prisma.course.findUnique({ where: { courseId } });
    if (!existing) {
      return NextResponse.json(
        { success: false, message: 'Course not found' },
        { status: 404 }
      );
    }

    const body = await request.json();

    // Step 1: Validate individual field types and ranges
    const partialValidation = courseUpdateSchema.safeParse(body);
    if (!partialValidation.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(partialValidation.error) },
        { status: 400 }
      );
    }

    const patch = partialValidation.data;

    // Step 2: Merge patch onto existing values and re-run full courseSchema
    const merged = {
      departmentId:          patch.departmentId          ?? existing.departmentId,
      code:                  patch.code                  ?? existing.code,
      name:                  patch.name                  ?? existing.name,
      creditTheory:          patch.creditTheory          ?? existing.creditTheory,
      creditLab:             patch.creditLab             ?? existing.creditLab,
      courseType:            patch.courseType            ?? existing.courseType,
      requiredEquipment:     patch.requiredEquipment     ?? existing.requiredEquipment,
      maxStudentsPerSession: patch.maxStudentsPerSession ?? existing.maxStudentsPerSession,
    };

    const mergedValidation = courseSchema.safeParse(merged);
    if (!mergedValidation.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(mergedValidation.error) },
        { status: 400 }
      );
    }

    // Step 3: Verify new department exists if departmentId is changing
    if (patch.departmentId !== undefined && patch.departmentId !== existing.departmentId) {
      const dept = await prisma.department.findUnique({ where: { departmentId: patch.departmentId } });
      if (!dept) {
        return NextResponse.json(
          { success: false, message: 'Department not found' },
          { status: 404 }
        );
      }
    }

    // Step 4: Check code uniqueness if code is changing
    if (patch.code !== undefined && patch.code !== existing.code) {
      const duplicate = await prisma.course.findFirst({
        where: { code: patch.code, NOT: { courseId } },
      });
      if (duplicate) {
        return NextResponse.json(
          { success: false, message: 'Another course with this code already exists' },
          { status: 409 }
        );
      }
    }

    // Step 5: Apply only the fields present in the original patch
    const course = await prisma.course.update({
      where: { courseId },
      data: {
        ...(patch.departmentId          !== undefined && { departmentId:          patch.departmentId }),
        ...(patch.code                  !== undefined && { code:                  patch.code }),
        ...(patch.name                  !== undefined && { name:                  patch.name }),
        ...(patch.creditTheory          !== undefined && { creditTheory:          patch.creditTheory }),
        ...(patch.creditLab             !== undefined && { creditLab:             patch.creditLab }),
        ...(patch.courseType            !== undefined && { courseType:            patch.courseType }),
        ...(patch.maxStudentsPerSession !== undefined && { maxStudentsPerSession: patch.maxStudentsPerSession }),
        ...(patch.requiredEquipment     !== undefined && { requiredEquipment:     patch.requiredEquipment ?? null }),
        ...(patch.isActive              !== undefined && { isActive:              patch.isActive }),
      },
      include: {
        department: { select: { departmentId: true, name: true, code: true } },
      },
    });

    return NextResponse.json({
      success: true,
      message: 'Course updated successfully',
      data:    course,
    });
  } catch (error) {
    console.error('Update course error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to update course' },
      { status: 500 }
    );
  }
}

// ==========================================
// ❌ DELETE /api/courses?id=
// ==========================================
export async function DELETE(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id || isNaN(parseInt(id, 10))) {
      return NextResponse.json(
        { success: false, message: 'Valid Course ID required' },
        { status: 400 }
      );
    }

    const courseId = parseInt(id, 10);

    const existing = await prisma.course.findUnique({
      where: { courseId },
      include: {
        _count: {
          select: {
            curriculumCourses:        true,
            facultyExpertise:         true,
            timetableEntries:         true,
            sectionCourseAssignments: true,
            prerequisites:            true,   // This course has prerequisites
            prerequisiteFor:          true,   // This course IS a prerequisite
          },
        },
      },
    });

    if (!existing) {
      return NextResponse.json(
        { success: false, message: 'Course not found' },
        { status: 404 }
      );
    }

    const c = existing._count;
    const blockers: string[] = [];
    if (c.curriculumCourses        > 0) blockers.push(`${c.curriculumCourses} curriculum mapping(s)`);
    if (c.facultyExpertise         > 0) blockers.push(`${c.facultyExpertise} faculty expertise record(s)`);
    if (c.timetableEntries         > 0) blockers.push(`${c.timetableEntries} timetable entry/entries`);
    if (c.sectionCourseAssignments > 0) blockers.push(`${c.sectionCourseAssignments} section assignment(s)`);
    if (c.prerequisites            > 0) blockers.push(`${c.prerequisites} prerequisite link(s)`);
    if (c.prerequisiteFor          > 0) blockers.push(`${c.prerequisiteFor} course(s) depend on it as a prerequisite`);

    if (blockers.length > 0) {
      return NextResponse.json(
        {
          success: false,
          message: `Cannot delete course: it is still linked to ${blockers.join(', ')}.`,
        },
        { status: 409 }
      );
    }

    await prisma.course.delete({ where: { courseId } });

    return NextResponse.json({
      success: true,
      message: 'Course deleted successfully',
    });
  } catch (error) {
    console.error('Delete course error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to delete course' },
      { status: 500 }
    );
  }
}