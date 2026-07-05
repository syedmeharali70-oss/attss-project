import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  schedulingSessionCreateSchema,
  schedulingSessionUpdateSchema,
  formatZodErrors,
} from '@/lib/validation';

const VALID_STATUSES = ['pending', 'running', 'completed', 'failed', 'published'] as const;
type ValidStatus = typeof VALID_STATUSES[number];

// GET /api/scheduling-sessions
// Optional: ?termId=1  ?status=pending
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const termIdParam = searchParams.get('termId');
    const statusParam = searchParams.get('status');

    if (termIdParam !== null) {
      const parsed = parseInt(termIdParam, 10);
      if (isNaN(parsed) || parsed <= 0) {
        return NextResponse.json(
          { success: false, message: 'termId must be a positive integer' },
          { status: 400 }
        );
      }
    }

    if (statusParam !== null && !VALID_STATUSES.includes(statusParam as ValidStatus)) {
      return NextResponse.json(
        { success: false, message: `Invalid status. Must be one of: ${VALID_STATUSES.join(', ')}` },
        { status: 400 }
      );
    }

    const where: Record<string, unknown> = {};
    if (termIdParam !== null) where.termId = parseInt(termIdParam, 10);
    if (statusParam !== null) where.status = statusParam;

    const sessions = await prisma.schedulingSession.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        term: {
          select: {
            termId:    true,
            label:     true,
            startDate: true,
            endDate:   true,
            isCurrent: true,
          },
        },
        triggeredByUser: {
          select: { userId: true, email: true },
        },
        _count: {
          select: {
            sectionCourseAssignments: true,
            timetableEntries:         true,
            constraintViolations:     true,
          },
        },
      },
    });

    return NextResponse.json({
      success: true,
      data:    sessions,
      count:   sessions.length,
    });
  } catch (error) {
    console.error('Get scheduling sessions error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to fetch scheduling sessions' },
      { status: 500 }
    );
  }
}

// POST /api/scheduling-sessions
export async function POST(request: NextRequest) {
  try {
    // triggeredBy is always the authenticated user — read from middleware header,
    // never from the request body. This is a security requirement.
    const triggeredByHeader = request.headers.get('x-user-id');
    if (!triggeredByHeader) {
      return NextResponse.json(
        { success: false, message: 'Authentication required' },
        { status: 401 }
      );
    }
    const triggeredBy = parseInt(triggeredByHeader, 10);
    if (isNaN(triggeredBy) || triggeredBy <= 0) {
      return NextResponse.json(
        { success: false, message: 'Invalid authenticated user' },
        { status: 401 }
      );
    }

    const body = await request.json();
    const validation = schedulingSessionCreateSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(validation.error) },
        { status: 400 }
      );
    }

    const data = validation.data;

    // Verify academic term exists
    const term = await prisma.academicTerm.findUnique({
      where: { termId: data.termId },
    });
    if (!term) {
      return NextResponse.json(
        { success: false, message: 'Academic term not found' },
        { status: 404 }
      );
    }

    const session = await prisma.schedulingSession.create({
      data: {
        termId:      data.termId,
        triggeredBy: triggeredBy,
        algorithm:   data.algorithm,
        status:      'pending',
      },
      include: {
        term: {
          select: { termId: true, label: true, isCurrent: true },
        },
        triggeredByUser: {
          select: { userId: true, email: true },
        },
      },
    });

    return NextResponse.json(
      { success: true, message: 'Scheduling session created successfully', data: session },
      { status: 201 }
    );
  } catch (error) {
    console.error('Create scheduling session error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to create scheduling session' },
      { status: 500 }
    );
  }
}

// PUT /api/scheduling-sessions?id=
// Admin can only update: algorithm (pending only) and reset status failed→pending.
export async function PUT(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id || isNaN(parseInt(id, 10)) || parseInt(id, 10) <= 0) {
      return NextResponse.json(
        { success: false, message: 'Valid Session ID required' },
        { status: 400 }
      );
    }

    const sessionId = parseInt(id, 10);

    const existing = await prisma.schedulingSession.findUnique({ where: { sessionId } });
    if (!existing) {
      return NextResponse.json(
        { success: false, message: 'Scheduling session not found' },
        { status: 404 }
      );
    }

    const body = await request.json();
    const validation = schedulingSessionUpdateSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(validation.error) },
        { status: 400 }
      );
    }

    const patch = validation.data;

// Business rule: algorithm can only be changed when the session is pending,
    // OR when simultaneously resetting a failed session back to pending.
    // The combined "reset + change algorithm" operation is valid — the admin
    // is preparing for a retry with a different algorithm.
    const willBePending = patch.status === 'pending' && existing.status === 'failed';
    if (patch.algorithm !== undefined && existing.status !== 'pending' && !willBePending) {
      return NextResponse.json(
        {
          success: false,
          message: `Algorithm cannot be changed once a session has started. Current status: ${existing.status}`,
        },
        { status: 409 }
      );
    }

    // Business rule: status transitions via admin API.
    // Only 'failed' → 'pending' (retry reset) is permitted.
    // All other status changes belong to the generator engine or the publish action.
    if (patch.status !== undefined) {
      const allowed =
        existing.status === 'failed' && patch.status === 'pending';

      if (!allowed) {
        return NextResponse.json(
          {
            success: false,
            message: `Status transition '${existing.status}' → '${patch.status}' is not permitted. Only a failed session can be reset to pending.`,
          },
          { status: 409 }
        );
      }
    }

    const session = await prisma.schedulingSession.update({
      where: { sessionId },
      data: {
        ...(patch.algorithm !== undefined && { algorithm: patch.algorithm }),
        ...(patch.status    !== undefined && { status:    patch.status }),
        // When resetting to pending, clear the generator metadata so the
        // next run starts cleanly without stale results from the failed run.
        ...(patch.status === 'pending' && {
          fitnessScore:    null,
          hardViolations:  0,
          softViolations:  0,
          generationCount: null,
          startedAt:       null,
          finishedAt:      null,
        }),
      },
      include: {
        term: {
          select: { termId: true, label: true, isCurrent: true },
        },
        triggeredByUser: {
          select: { userId: true, email: true },
        },
      },
    });

    return NextResponse.json({
      success: true,
      message: patch.status === 'pending'
        ? 'Scheduling session reset to pending. Generator metadata cleared.'
        : 'Scheduling session updated successfully',
      data: session,
    });
  } catch (error) {
    console.error('Update scheduling session error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to update scheduling session' },
      { status: 500 }
    );
  }
}

// DELETE /api/scheduling-sessions?id=
// Hard delete with cascade of owned/ephemeral children.
// Blocks on published timetable, running status, or committed timetable entries.
export async function DELETE(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id || isNaN(parseInt(id, 10)) || parseInt(id, 10) <= 0) {
      return NextResponse.json(
        { success: false, message: 'Valid Session ID required' },
        { status: 400 }
      );
    }

    const sessionId = parseInt(id, 10);

    const existing = await prisma.schedulingSession.findUnique({
      where: { sessionId },
      include: {
        _count: {
          select: {
            timetableEntries:     true,
            constraintViolations: true,
          },
        },
        publishedTimetable: { select: { publishId: true } },
      },
    });

    if (!existing) {
      return NextResponse.json(
        { success: false, message: 'Scheduling session not found' },
        { status: 404 }
      );
    }

    // Block: published sessions cannot be deleted
    if (existing.publishedTimetable) {
      return NextResponse.json(
        {
          success: false,
          message: 'Cannot delete a published scheduling session. Unpublish it first.',
        },
        { status: 409 }
      );
    }

    // Block: generator is actively running
    if (existing.status === 'running') {
      return NextResponse.json(
        {
          success: false,
          message: 'Cannot delete a session while the generator is running.',
        },
        { status: 409 }
      );
    }

    // Block: committed timetable data exists (generator completed a run)
    const blockers: string[] = [];
    if (existing._count.timetableEntries     > 0) blockers.push(`${existing._count.timetableEntries} timetable entry/entries`);
    if (existing._count.constraintViolations > 0) blockers.push(`${existing._count.constraintViolations} constraint violation(s)`);

    if (blockers.length > 0) {
      return NextResponse.json(
        {
          success: false,
          message: `Cannot delete this session: it has ${blockers.join(' and ')}. Review or clear the generated data first.`,
        },
        { status: 409 }
      );
    }

    // Safe to delete — cascade-remove owned children first, then the session.
    // FK order: staging/assignments/configs have FK on sessionId,
    //           session itself is deleted last.
    await prisma.$transaction(async (tx) => {
      await tx.timetableStaging.deleteMany({ where: { sessionId } });
      await tx.sectionCourseAssignment.deleteMany({ where: { sessionId } });
      await tx.softConstraintConfig.deleteMany({ where: { sessionId } });
      await tx.schedulingSession.delete({ where: { sessionId } });
    });

    return NextResponse.json({
      success: true,
      message: 'Scheduling session deleted successfully',
    });
  } catch (error) {
    console.error('Delete scheduling session error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to delete scheduling session' },
      { status: 500 }
    );
  }
}