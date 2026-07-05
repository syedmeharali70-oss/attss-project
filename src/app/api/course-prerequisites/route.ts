import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { coursePrerequisiteSchema, formatZodErrors } from '@/lib/validation';

// ─── Circular dependency detection ──────────────────────────────────────────
// BFS: starting from `startCourseId`, walk the prerequisite graph to
// determine whether `targetCourseId` is reachable. If it is, adding
// (targetCourseId → startCourseId) as a new prerequisite would create a cycle.
//
// Direction: for each visited node, fetch courses that list it as a
// prerequisite (i.e. the courses whose courseId points to it via
// prerequisiteCourseId). This traverses "upstream" from the proposed
// prerequisite back toward the course we're trying to add for.
//
// Example: A → B already exists. We want to add B → A.
//   BFS starts at B's prerequisites (which already include A).
//   We find A immediately → cycle detected.
//
// Complexity: O(V+E) where V = courses, E = prerequisite edges.
// Acceptable for a university catalog of up to ~500 courses.

// AFTER — single DB query, in-memory BFS
async function wouldCreateCycle(courseId: number, prerequisiteCourseId: number): Promise<boolean> {
  // Fetch the entire prerequisite graph in one query and build an
  // adjacency map: courseId → Set of its prerequisiteCourseIds.
  // For a typical university catalog this table has <1000 rows — one
  // small query is far cheaper than one query per BFS node visited.
  const allEdges = await prisma.coursePrerequisite.findMany({
    select: { courseId: true, prerequisiteCourseId: true },
  });

  const adj = new Map<number, number[]>();
  for (const { courseId: cid, prerequisiteCourseId: pid } of allEdges) {
    const existing = adj.get(cid);
    if (existing) {
      existing.push(pid);
    } else {
      adj.set(cid, [pid]);
    }
  }

  // BFS in memory — identical logic to the original, same traversal direction.
  // Start at prerequisiteCourseId and walk its prerequisite chain.
  // If we reach courseId, adding (courseId → prerequisiteCourseId) would cycle.
  const visited = new Set<number>();
  const queue   = [prerequisiteCourseId];

  while (queue.length > 0) {
    const current = queue.shift()!;

    if (current === courseId) return true;
    if (visited.has(current))  continue;
    visited.add(current);

    const neighbors = adj.get(current) ?? [];
    for (const pid of neighbors) {
      if (!visited.has(pid)) {
        queue.push(pid);
      }
    }
  }

  return false;
}

// GET /api/course-prerequisites
// Supports: ?courseId=1  ?prerequisiteCourseId=1
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const courseIdParam       = searchParams.get('courseId');
    const prereqCourseIdParam = searchParams.get('prerequisiteCourseId');

    if (courseIdParam !== null) {
      const parsed = parseInt(courseIdParam, 10);
      if (isNaN(parsed) || parsed <= 0) {
        return NextResponse.json(
          { success: false, message: 'courseId must be a positive integer' },
          { status: 400 }
        );
      }
    }

    if (prereqCourseIdParam !== null) {
      const parsed = parseInt(prereqCourseIdParam, 10);
      if (isNaN(parsed) || parsed <= 0) {
        return NextResponse.json(
          { success: false, message: 'prerequisiteCourseId must be a positive integer' },
          { status: 400 }
        );
      }
    }

    const where: Record<string, unknown> = {};
    if (courseIdParam !== null)       where.courseId             = parseInt(courseIdParam, 10);
    if (prereqCourseIdParam !== null) where.prerequisiteCourseId = parseInt(prereqCourseIdParam, 10);

    const prereqs = await prisma.coursePrerequisite.findMany({
      where,
      orderBy: [{ courseId: 'asc' }, { prerequisiteCourseId: 'asc' }],
      include: {
        course: {
          select: {
            courseId:   true,
            code:       true,
            name:       true,
            courseType: true,
            isActive:   true,
          },
        },
        prerequisiteCourse: {
          select: {
            courseId:   true,
            code:       true,
            name:       true,
            courseType: true,
            isActive:   true,
          },
        },
      },
    });

    return NextResponse.json({
      success: true,
      data:    prereqs,
      count:   prereqs.length,
    });
  } catch (error) {
    console.error('Get course prerequisites error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to fetch course prerequisites' },
      { status: 500 }
    );
  }
}

// POST /api/course-prerequisites
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    const validation = coursePrerequisiteSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(validation.error) },
        { status: 400 }
      );
    }

    const data = validation.data;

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
        { success: false, message: 'Cannot add prerequisites to an inactive course' },
        { status: 409 }
      );
    }

    // Verify prerequisite course exists and is active
    const prereqCourse = await prisma.course.findUnique({
      where: { courseId: data.prerequisiteCourseId },
    });
    if (!prereqCourse) {
      return NextResponse.json(
        { success: false, message: 'Prerequisite course not found' },
        { status: 404 }
      );
    }
    if (!prereqCourse.isActive) {
      return NextResponse.json(
        { success: false, message: 'Cannot use an inactive course as a prerequisite' },
        { status: 409 }
      );
    }

    // Circular dependency detection
    // Check if adding (courseId=A, prereq=B) would create A→...→A
    const cycle = await wouldCreateCycle(data.courseId, data.prerequisiteCourseId);
    if (cycle) {
      return NextResponse.json(
        {
          success: false,
          message: `Cannot add this prerequisite: it would create a circular dependency. "${prereqCourse.code}" already depends on "${course.code}" directly or transitively.`,
        },
        { status: 409 }
      );
    }

    try {
      const prereq = await prisma.coursePrerequisite.create({
        data: {
          courseId:             data.courseId,
          prerequisiteCourseId: data.prerequisiteCourseId,
        },
        include: {
          course: {
            select: { courseId: true, code: true, name: true, courseType: true },
          },
          prerequisiteCourse: {
            select: { courseId: true, code: true, name: true, courseType: true },
          },
        },
      });

      return NextResponse.json(
        { success: true, message: 'Course prerequisite added successfully', data: prereq },
        { status: 201 }
      );
    } catch (e: any) {
      if (e?.code === 'P2002') {
        return NextResponse.json(
          {
            success: false,
            message: `"${prereqCourse.code}" is already a prerequisite of "${course.code}"`,
          },
          { status: 409 }
        );
      }
      throw e;
    }
  } catch (error) {
    console.error('Create course prerequisite error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to add course prerequisite' },
      { status: 500 }
    );
  }
}

// DELETE /api/course-prerequisites?courseId=X&prerequisiteCourseId=Y
// No PUT — the composite PK has no mutable payload fields.
// No downstream FK guards — nothing references CoursePrerequisite.
export async function DELETE(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const courseIdParam       = searchParams.get('courseId');
    const prereqCourseIdParam = searchParams.get('prerequisiteCourseId');

    const courseId             = courseIdParam       !== null ? parseInt(courseIdParam, 10)       : NaN;
    const prerequisiteCourseId = prereqCourseIdParam !== null ? parseInt(prereqCourseIdParam, 10) : NaN;

    if (isNaN(courseId) || courseId <= 0 || isNaN(prerequisiteCourseId) || prerequisiteCourseId <= 0) {
      return NextResponse.json(
        { success: false, message: 'Valid courseId and prerequisiteCourseId are required' },
        { status: 400 }
      );
    }

    const existing = await prisma.coursePrerequisite.findUnique({
      where: { courseId_prerequisiteCourseId: { courseId, prerequisiteCourseId } },
    });
    if (!existing) {
      return NextResponse.json(
        { success: false, message: 'Course prerequisite not found' },
        { status: 404 }
      );
    }

    await prisma.coursePrerequisite.delete({
      where: { courseId_prerequisiteCourseId: { courseId, prerequisiteCourseId } },
    });

    return NextResponse.json({
      success: true,
      message: 'Course prerequisite removed successfully',
    });
  } catch (error) {
    console.error('Delete course prerequisite error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to remove course prerequisite' },
      { status: 500 }
    );
  }
}