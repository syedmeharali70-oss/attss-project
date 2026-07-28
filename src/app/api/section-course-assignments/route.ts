import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  sectionCourseAssignmentSchema,
  sectionCourseAssignmentUpdateSchema,
  formatZodErrors,
} from '@/lib/validation';

// ── Session status guard (shared across POST / PUT / DELETE) ────────────────
async function getSessionAndCheckStatus(
  sessionId: number
): Promise<{ session: { sessionId: number; status: string } | null; blocked: NextResponse | null }> {
  const session = await prisma.schedulingSession.findUnique({
    where:  { sessionId },
    select: { sessionId: true, status: true },
  });
  if (!session) {
    return {
      session: null,
      blocked: NextResponse.json(
        { success: false, message: 'Scheduling session not found' },
        { status: 404 }
      ),
    };
  }
  if (session.status === 'running') {
    return {
      session,
      blocked: NextResponse.json(
        { success: false, message: 'Cannot modify assignments while the scheduling session is running' },
        { status: 409 }
      ),
    };
  }
  if (session.status === 'published') {
    return {
      session,
      blocked: NextResponse.json(
        { success: false, message: 'Cannot modify assignments for a published scheduling session' },
        { status: 409 }
      ),
    };
  }
  return { session, blocked: null };
}

// GET /api/section-course-assignments
// Supports: ?sessionId=1  ?sectionId=1  ?courseId=1  ?facultyId=1
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const sessionIdParam = searchParams.get('sessionId');
    const sectionIdParam = searchParams.get('sectionId');
    const courseIdParam  = searchParams.get('courseId');
    const facultyIdParam = searchParams.get('facultyId');

    const intParams = { sessionIdParam, sectionIdParam, courseIdParam, facultyIdParam };
    for (const [key, val] of Object.entries(intParams)) {
      if (val !== null) {
        const parsed = parseInt(val, 10);
        if (isNaN(parsed) || parsed <= 0) {
          const fieldName = key.replace('Param', '');
          return NextResponse.json(
            { success: false, message: `${fieldName} must be a positive integer` },
            { status: 400 }
          );
        }
      }
    }

    const where: Record<string, unknown> = {};
    if (sessionIdParam !== null) where.sessionId = parseInt(sessionIdParam, 10);
    if (sectionIdParam !== null) where.sectionId  = parseInt(sectionIdParam, 10);
    if (courseIdParam  !== null) where.courseId   = parseInt(courseIdParam, 10);
    if (facultyIdParam !== null) where.facultyId  = parseInt(facultyIdParam, 10);

    const assignments = await prisma.sectionCourseAssignment.findMany({
      where,
      orderBy: [{ sessionId: 'asc' }, { sectionId: 'asc' }, { courseId: 'asc' }],
      include: {
        session: {
          select: {
            sessionId: true,
            status:    true,
            algorithm: true,
            term: { select: { termId: true, label: true } },
          },
        },
        section: {
          select: {
            sectionId:      true,
            sectionLabel:   true,
            semesterNumber: true,
            shift:          true,
            curriculum: {
              select: {
                curriculumId: true,
                versionLabel: true,
                program: { select: { code: true, name: true } },
              },
            },
          },
        },
        course: {
          select: {
            courseId:   true,
            code:       true,
            name:       true,
            courseType: true,
            isActive:   true,
          },
        },
        faculty: {
          select: {
            facultyId:    true,
            employeeCode: true,
            fullName:     true,
            isActive:     true,
          },
        },
        room: {
          select: {
            roomId:     true,
            roomNumber: true,
            roomType:   true,
            capacity:   true,
            building: { select: { code: true, name: true } },
          },
        },
      },
    });

    return NextResponse.json({
      success: true,
      data:    assignments,
      count:   assignments.length,
    });
  } catch (error) {
    console.error('Get section course assignments error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to fetch section course assignments' },
      { status: 500 }
    );
  }
}

// POST /api/section-course-assignments
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    const validation = sectionCourseAssignmentSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(validation.error) },
        { status: 400 }
      );
    }

    const data = validation.data;

    // Session guard
    const { blocked } = await getSessionAndCheckStatus(data.sessionId);
    if (blocked) return blocked;

    // Verify section exists and is active
    const section = await prisma.section.findUnique({
      where:   { sectionId: data.sectionId },
      include: { curriculum: { select: { curriculumId: true } } },
    });
    if (!section) {
      return NextResponse.json(
        { success: false, message: 'Section not found' },
        { status: 404 }
      );
    }
    if (!section.isActive) {
      return NextResponse.json(
        { success: false, message: 'Cannot assign courses to an inactive section' },
        { status: 409 }
      );
    }

    // Verify course exists and is active
    const course = await prisma.course.findUnique({ where: { courseId: data.courseId } });
    if (!course) {
      return NextResponse.json(
        { success: false, message: 'Course not found' },
        { status: 404 }
      );
    }
    if (!course.isActive) {
      return NextResponse.json(
        { success: false, message: 'Cannot assign an inactive course' },
        { status: 409 }
      );
    }

    // Business rule: course must be in the section's curriculum
    const curriculumCourse = await prisma.curriculumCourse.findFirst({
      where: {
        curriculumId: section.curriculum.curriculumId,
        courseId:     data.courseId,
      },
    });
    if (!curriculumCourse) {
      return NextResponse.json(
        {
          success: false,
          message: `Course "${course.code}" is not part of the section's curriculum. Only courses in the curriculum can be assigned to this section.`,
        },
        { status: 409 }
      );
    }

    // Faculty hint validation (optional)
    if (data.facultyId != null) {
      const faculty = await prisma.faculty.findUnique({ where: { facultyId: data.facultyId } });
      if (!faculty) {
        return NextResponse.json(
          { success: false, message: 'Faculty member not found' },
          { status: 404 }
        );
      }
      if (!faculty.isActive) {
        return NextResponse.json(
          { success: false, message: 'Cannot assign an inactive faculty member' },
          { status: 409 }
        );
      }
      // Check faculty expertise — must be qualified to teach this course
      const expertise = await prisma.facultyCourseExpertise.findUnique({
        where: { facultyId_courseId: { facultyId: data.facultyId, courseId: data.courseId } },
      });
      if (!expertise) {
        return NextResponse.json(
          {
            success: false,
            message: `Faculty member "${faculty.fullName}" does not have recorded expertise for course "${course.code}". Update their course expertise first.`,
          },
          { status: 409 }
        );
      }
    }

    // Room hint validation (optional)
    if (data.roomId != null) {
      const room = await prisma.room.findUnique({ where: { roomId: data.roomId } });
      if (!room) {
        return NextResponse.json(
          { success: false, message: 'Room not found' },
          { status: 404 }
        );
      }
      if (!room.isActive) {
        return NextResponse.json(
          { success: false, message: 'Cannot assign an inactive room' },
          { status: 409 }
        );
      }
    }

    try {
      // source is not set explicitly here — SectionCourseAssignment.source
      // defaults to 'MANUAL' at the schema level (see Milestone 1), which is
      // already correct for a row created directly through this admin-facing
      // endpoint. Only the generator (assignmentGenerator.ts) and the clone
      // endpoint (clone_route.ts) need to override that default, since they
      // explicitly write 'AUTO' / 'COPY'.
      const assignment = await prisma.sectionCourseAssignment.create({
        data: {
          sessionId:             data.sessionId,
          sectionId:             data.sectionId,
          courseId:              data.courseId,
          facultyId:             data.facultyId ?? null,
          roomId:                data.roomId    ?? null,
          isElective:            data.isElective,
          isRepeat:              data.isRepeat,
          respectsFacultyPolicy: data.respectsFacultyPolicy,
          overrideNotes:         data.overrideNotes ?? null,
        },
        include: {
          section: { select: { sectionId: true, sectionLabel: true, semesterNumber: true } },
          course:  { select: { courseId: true, code: true, name: true } },
          faculty: { select: { facultyId: true, employeeCode: true, fullName: true } },
          room:    { select: { roomId: true, roomNumber: true } },
        },
      });

      return NextResponse.json(
        { success: true, message: 'Section course assignment created successfully', data: assignment },
        { status: 201 }
      );
    } catch (e: any) {
      if (e?.code === 'P2002') {
        return NextResponse.json(
          {
            success: false,
            message: `Course "${course.code}" is already assigned to this section in the current scheduling session`,
          },
          { status: 409 }
        );
      }
      throw e;
    }
  } catch (error) {
    console.error('Create section course assignment error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to create section course assignment' },
      { status: 500 }
    );
  }
}

// PUT /api/section-course-assignments?id=
// Only updates hint fields and policy flags — identity fields are immutable.
export async function PUT(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id || isNaN(parseInt(id, 10)) || parseInt(id, 10) <= 0) {
      return NextResponse.json(
        { success: false, message: 'Valid Assignment ID required' },
        { status: 400 }
      );
    }

    const assignmentId = parseInt(id, 10);

    const existing = await prisma.sectionCourseAssignment.findUnique({
      where: { assignmentId },
    });
    if (!existing) {
      return NextResponse.json(
        { success: false, message: 'Section course assignment not found' },
        { status: 404 }
      );
    }

    // Session guard using the existing assignment's sessionId
    const { blocked } = await getSessionAndCheckStatus(existing.sessionId);
    if (blocked) return blocked;

    const body = await request.json();
    const validation = sectionCourseAssignmentUpdateSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(validation.error) },
        { status: 400 }
      );
    }

    const patch = validation.data;

    // Faculty hint validation if changing
    if (patch.facultyId != null) {
      const faculty = await prisma.faculty.findUnique({ where: { facultyId: patch.facultyId } });
      if (!faculty) {
        return NextResponse.json({ success: false, message: 'Faculty member not found' }, { status: 404 });
      }
      if (!faculty.isActive) {
        return NextResponse.json({ success: false, message: 'Cannot assign an inactive faculty member' }, { status: 409 });
      }
      const expertise = await prisma.facultyCourseExpertise.findUnique({
        where: { facultyId_courseId: { facultyId: patch.facultyId, courseId: existing.courseId } },
      });
      if (!expertise) {
        return NextResponse.json(
          {
            success: false,
            message: `Faculty member "${faculty.fullName}" does not have recorded expertise for this course. Update their course expertise first.`,
          },
          { status: 409 }
        );
      }
    }

    // Room hint validation if changing
    if (patch.roomId != null) {
      const room = await prisma.room.findUnique({ where: { roomId: patch.roomId } });
      if (!room) {
        return NextResponse.json({ success: false, message: 'Room not found' }, { status: 404 });
      }
      if (!room.isActive) {
        return NextResponse.json({ success: false, message: 'Cannot assign an inactive room' }, { status: 409 });
      }
    }

    // NEW (Planning redesign, Milestone 7): editing facultyId, roomId, or
    // overrideNotes is the specific, deliberate admin action that means
    // "I am taking manual control of this assignment." The moment any of
    // these three fields is touched — regardless of the row's current
    // source (AUTO, COPY, or already MANUAL) — source flips to MANUAL.
    // This is a one-way transition: nothing in this codebase ever moves a
    // row's source back to AUTO or COPY once it becomes MANUAL. isElective,
    // isRepeat, and respectsFacultyPolicy are metadata/policy flags, not
    // evidence of a faculty/room override decision, so editing only those
    // does not flip source.
    const touchesOverrideFields =
      patch.facultyId     !== undefined ||
      patch.roomId        !== undefined ||
      patch.overrideNotes !== undefined;

    const assignment = await prisma.sectionCourseAssignment.update({
      where: { assignmentId },
      data: {
        ...(patch.facultyId            !== undefined && { facultyId:            patch.facultyId ?? null }),
        ...(patch.roomId               !== undefined && { roomId:               patch.roomId    ?? null }),
        ...(patch.isElective           !== undefined && { isElective:           patch.isElective }),
        ...(patch.isRepeat             !== undefined && { isRepeat:             patch.isRepeat }),
        ...(patch.respectsFacultyPolicy !== undefined && { respectsFacultyPolicy: patch.respectsFacultyPolicy }),
        ...(patch.overrideNotes        !== undefined && { overrideNotes:        patch.overrideNotes ?? null }),
        ...(touchesOverrideFields && { source: 'MANUAL' }),
      },
      include: {
        section: { select: { sectionId: true, sectionLabel: true, semesterNumber: true } },
        course:  { select: { courseId: true, code: true, name: true } },
        faculty: { select: { facultyId: true, employeeCode: true, fullName: true } },
        room:    { select: { roomId: true, roomNumber: true } },
        session: { select: { sessionId: true, status: true, term: { select: { label: true } } } },
      },
    });

    return NextResponse.json({
      success: true,
      message: 'Section course assignment updated successfully',
      data:    assignment,
    });
  } catch (error) {
    console.error('Update section course assignment error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to update section course assignment' },
      { status: 500 }
    );
  }
}

// DELETE /api/section-course-assignments?id=
// No downstream FKs — safe to delete when session is not running/published.
export async function DELETE(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id || isNaN(parseInt(id, 10)) || parseInt(id, 10) <= 0) {
      return NextResponse.json(
        { success: false, message: 'Valid Assignment ID required' },
        { status: 400 }
      );
    }

    const assignmentId = parseInt(id, 10);

    const existing = await prisma.sectionCourseAssignment.findUnique({
      where: { assignmentId },
    });
    if (!existing) {
      return NextResponse.json(
        { success: false, message: 'Section course assignment not found' },
        { status: 404 }
      );
    }

    const { blocked } = await getSessionAndCheckStatus(existing.sessionId);
    if (blocked) return blocked;

    await prisma.sectionCourseAssignment.delete({ where: { assignmentId } });

    return NextResponse.json({
      success: true,
      message: 'Section course assignment deleted successfully',
    });
  } catch (error) {
    console.error('Delete section course assignment error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to delete section course assignment' },
      { status: 500 }
    );
  }
}