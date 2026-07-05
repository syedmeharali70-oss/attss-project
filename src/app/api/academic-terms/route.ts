import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  academicTermSchema,
  academicTermBase,
  academicTermUpdateSchema,
  formatZodErrors,
} from '@/lib/validation';

// GET /api/academic-terms
// Optional: ?isCurrent=true
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const isCurrentParam  = searchParams.get('isCurrent');

    const where: Record<string, unknown> = {};
    if (isCurrentParam !== null) where.isCurrent = isCurrentParam === 'true';

    const terms = await prisma.academicTerm.findMany({
      where,
      orderBy: { startDate: 'desc' },
      include: {
        _count: {
          select: {
            schedulingSessions:  true,
            publishedTimetables: true,
          },
        },
      },
    });

    return NextResponse.json({
      success: true,
      data:    terms,
      count:   terms.length,
    });
  } catch (error) {
    console.error('Get academic terms error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to fetch academic terms' },
      { status: 500 }
    );
  }
}

// POST /api/academic-terms
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    const validation = academicTermSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(validation.error) },
        { status: 400 }
      );
    }

    const data = validation.data;

    // label is @unique — check before create for a clean 409
    const existing = await prisma.academicTerm.findUnique({
      where: { label: data.label },
    });
    if (existing) {
      return NextResponse.json(
        { success: false, message: 'An academic term with this label already exists' },
        { status: 409 }
      );
    }

    // Business rule: at most one current term. If isCurrent is true,
    // clear all other terms' isCurrent in the same transaction.
    try {
      const term = await prisma.$transaction(async (tx) => {
        if (data.isCurrent) {
          await tx.academicTerm.updateMany({
            where: { isCurrent: true },
            data:  { isCurrent: false },
          });
        }

        return tx.academicTerm.create({
          data: {
            label:     data.label,
            startDate: data.startDate,
            endDate:   data.endDate,
            isCurrent: data.isCurrent,
          },
        });
      });

      return NextResponse.json(
        {
          success: true,
          message: data.isCurrent
            ? 'Academic term created and set as the current term. Any previously current term has been deactivated.'
            : 'Academic term created successfully',
          data: term,
        },
        { status: 201 }
      );
    } catch (e: any) {
      if (e?.code === 'P2002') {
        return NextResponse.json(
          { success: false, message: 'An academic term with this label already exists' },
          { status: 409 }
        );
      }
      throw e;
    }
  } catch (error) {
    console.error('Create academic term error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to create academic term' },
      { status: 500 }
    );
  }
}

// PUT /api/academic-terms?id=
export async function PUT(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id || isNaN(parseInt(id, 10)) || parseInt(id, 10) <= 0) {
      return NextResponse.json(
        { success: false, message: 'Valid Term ID required' },
        { status: 400 }
      );
    }

    const termId = parseInt(id, 10);

    const existing = await prisma.academicTerm.findUnique({ where: { termId } });
    if (!existing) {
      return NextResponse.json(
        { success: false, message: 'Academic term not found' },
        { status: 404 }
      );
    }

    const body = await request.json();

    // Step 1: validate individual field types and ranges
    const partialValidation = academicTermUpdateSchema.safeParse(body);
    if (!partialValidation.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(partialValidation.error) },
        { status: 400 }
      );
    }

    const patch = partialValidation.data;

    // Step 2: merge patch onto existing values and re-run the full schema
    // to enforce cross-field invariants even on partial updates.
    // A PUT of { startDate: "2030-01-01" } alone would pass the partial
    // check (endDate absent → refinement skipped) but produce startDate > endDate.
    const merged = {
      label:     patch.label     ?? existing.label,
      startDate: patch.startDate ?? existing.startDate,
      endDate:   patch.endDate   ?? existing.endDate,
      isCurrent: patch.isCurrent ?? existing.isCurrent,
    };

    const mergedValidation = academicTermSchema.safeParse(merged);
    if (!mergedValidation.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(mergedValidation.error) },
        { status: 400 }
      );
    }

    // Step 3: label uniqueness — check if label is changing
    if (patch.label !== undefined && patch.label !== existing.label) {
      const duplicate = await prisma.academicTerm.findFirst({
        where: { label: patch.label, NOT: { termId } },
      });
      if (duplicate) {
        return NextResponse.json(
          { success: false, message: 'Another academic term with this label already exists' },
          { status: 409 }
        );
      }
    }

    // Step 4: isCurrent business rule — if activating this term, clear others
    const activating = patch.isCurrent === true && !existing.isCurrent;

    try {
      const term = await prisma.$transaction(async (tx) => {
        if (activating) {
          await tx.academicTerm.updateMany({
            where: { isCurrent: true, NOT: { termId } },
            data:  { isCurrent: false },
          });
        }

        return tx.academicTerm.update({
          where: { termId },
          data: {
            ...(patch.label     !== undefined && { label:     patch.label }),
            ...(patch.startDate !== undefined && { startDate: patch.startDate }),
            ...(patch.endDate   !== undefined && { endDate:   patch.endDate }),
            ...(patch.isCurrent !== undefined && { isCurrent: patch.isCurrent }),
          },
        });
      });

      return NextResponse.json({
        success: true,
        message: activating
          ? 'Academic term updated and set as the current term. Any previously current term has been deactivated.'
          : 'Academic term updated successfully',
        data: term,
      });
    } catch (e: any) {
      if (e?.code === 'P2002') {
        return NextResponse.json(
          { success: false, message: 'Another academic term with this label already exists' },
          { status: 409 }
        );
      }
      throw e;
    }
  } catch (error) {
    console.error('Update academic term error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to update academic term' },
      { status: 500 }
    );
  }
}

// DELETE /api/academic-terms?id= — hard delete with dependency guard
export async function DELETE(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id || isNaN(parseInt(id, 10)) || parseInt(id, 10) <= 0) {
      return NextResponse.json(
        { success: false, message: 'Valid Term ID required' },
        { status: 400 }
      );
    }

    const termId = parseInt(id, 10);

    const existing = await prisma.academicTerm.findUnique({
      where: { termId },
      include: {
        _count: {
          select: {
            schedulingSessions:  true,
            publishedTimetables: true,
          },
        },
      },
    });

    if (!existing) {
      return NextResponse.json(
        { success: false, message: 'Academic term not found' },
        { status: 404 }
      );
    }

    const c = existing._count;
    const blockers: string[] = [];
    if (c.schedulingSessions  > 0) blockers.push(`${c.schedulingSessions} scheduling session(s)`);
    if (c.publishedTimetables > 0) blockers.push(`${c.publishedTimetables} published timetable(s)`);

    if (blockers.length > 0) {
      return NextResponse.json(
        {
          success: false,
          message: `Cannot delete academic term: it is still linked to ${blockers.join(', ')}.`,
        },
        { status: 409 }
      );
    }

    try {
      await prisma.academicTerm.delete({ where: { termId } });
    } catch (e: any) {
      // P2003: a scheduling session was created in the race window between
      // the _count check and this delete call.
      if (e?.code === 'P2003') {
        return NextResponse.json(
          {
            success: false,
            message: 'Cannot delete academic term: a scheduling session was just linked to it. Please refresh and try again.',
          },
          { status: 409 }
        );
      }
      throw e;
    }

    return NextResponse.json({
      success: true,
      message: 'Academic term deleted successfully',
    });
  } catch (error) {
    console.error('Delete academic term error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to delete academic term' },
      { status: 500 }
    );
  }
}