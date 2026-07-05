import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { curriculumSchema, curriculumUpdateSchema, formatZodErrors } from '@/lib/validation';

// GET /api/curricula
// Optional: ?programId=1  ?isActive=true
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const programId = searchParams.get('programId');
    const isActive  = searchParams.get('isActive');

    const where: Record<string, unknown> = {};
    if (programId) where.programId = parseInt(programId, 10);
    if (isActive !== null) where.isActive = isActive === 'true';

    const curricula = await prisma.curriculum.findMany({
      where,
      orderBy: [{ programId: 'asc' }, { versionLabel: 'asc' }],
      include: {
        program: { select: { programId: true, name: true, code: true } },
        _count:  { select: { sections: true, curriculumCourses: true } },
      },
    });

    return NextResponse.json({
      success: true,
      data:    curricula,
      count:   curricula.length,
    });
  } catch (error) {
    console.error('Get curricula error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to fetch curricula' },
      { status: 500 }
    );
  }
}

// POST /api/curricula
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    const validation = curriculumSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(validation.error) },
        { status: 400 }
      );
    }

    const data = validation.data;

    // Verify program exists and is active
    const program = await prisma.program.findUnique({
      where: { programId: data.programId },
    });
    if (!program) {
      return NextResponse.json(
        { success: false, message: 'Program not found' },
        { status: 404 }
      );
    }
    if (!program.isActive) {
      return NextResponse.json(
        { success: false, message: 'Cannot create a curriculum for an inactive program' },
        { status: 409 }
      );
    }

    // Composite unique: [programId, versionLabel]
    const existing = await prisma.curriculum.findFirst({
      where: { programId: data.programId, versionLabel: data.versionLabel },
    });
    if (existing) {
      return NextResponse.json(
        { success: false, message: 'A curriculum with this version label already exists for the selected program' },
        { status: 409 }
      );
    }

    // Curricula are created inactive by default so the admin
    // explicitly activates when ready — prevents accidental
    // activation of an incomplete curriculum on creation.
    const curriculum = await prisma.curriculum.create({
      data: {
        programId:    data.programId,
        versionLabel: data.versionLabel,
        isActive:     false,
        ...(data.effectiveFrom != null && { effectiveFrom: data.effectiveFrom }),
      },
      include: {
        program: { select: { programId: true, name: true, code: true } },
      },
    });

    return NextResponse.json(
      { success: true, message: 'Curriculum created successfully', data: curriculum },
      { status: 201 }
    );
  } catch (error) {
    console.error('Create curriculum error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to create curriculum' },
      { status: 500 }
    );
  }
}

// PUT /api/curricula?id=
export async function PUT(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id || isNaN(parseInt(id, 10))) {
      return NextResponse.json(
        { success: false, message: 'Valid Curriculum ID required' },
        { status: 400 }
      );
    }

    const curriculumId = parseInt(id, 10);

    const existing = await prisma.curriculum.findUnique({ where: { curriculumId } });
    if (!existing) {
      return NextResponse.json(
        { success: false, message: 'Curriculum not found' },
        { status: 404 }
      );
    }

    const body = await request.json();
    const validation = curriculumUpdateSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(validation.error) },
        { status: 400 }
      );
    }

    const data = validation.data;

    // If programId is changing, verify the new program exists and is active
    if (data.programId !== undefined && data.programId !== existing.programId) {
      const program = await prisma.program.findUnique({ where: { programId: data.programId } });
      if (!program) {
        return NextResponse.json(
          { success: false, message: 'Program not found' },
          { status: 404 }
        );
      }
      if (!program.isActive) {
        return NextResponse.json(
          { success: false, message: 'Cannot reassign curriculum to an inactive program' },
          { status: 409 }
        );
      }
    }

    // Composite unique check if programId or versionLabel is changing
    const targetProgramId    = data.programId    ?? existing.programId;
    const targetVersionLabel = data.versionLabel ?? existing.versionLabel;

    if (data.programId !== undefined || data.versionLabel !== undefined) {
      const duplicate = await prisma.curriculum.findFirst({
        where: {
          programId:    targetProgramId,
          versionLabel: targetVersionLabel,
          NOT: { curriculumId },
        },
      });
      if (duplicate) {
        return NextResponse.json(
          { success: false, message: 'Another curriculum with this version label already exists for the selected program' },
          { status: 409 }
        );
      }
    }

    // ── Business rule: one active curriculum per program ──────────────
    // When activating this curriculum, atomically deactivate any other
    // active curriculum for the same program inside a transaction.
    // This prevents ambiguity in timetable generation where sections
    // must resolve exactly one active curriculum per program.
    // ──────────────────────────────────────────────────────────────────
    if (data.isActive === true && !existing.isActive) {
      const curriculum = await prisma.$transaction(async (tx) => {
        // Deactivate all other active curricula for the same program
        await tx.curriculum.updateMany({
          where: {
            programId: targetProgramId,
            isActive:  true,
            NOT: { curriculumId },
          },
          data: { isActive: false },
        });

        // Activate this curriculum
        return tx.curriculum.update({
          where: { curriculumId },
          data: {
            isActive: true,
            ...(data.programId     !== undefined && { programId:     data.programId }),
            ...(data.versionLabel  !== undefined && { versionLabel:  data.versionLabel }),
            ...(data.effectiveFrom !== undefined && { effectiveFrom: data.effectiveFrom ?? null }),
          },
          include: {
            program: { select: { programId: true, name: true, code: true } },
          },
        });
      });

      return NextResponse.json({
        success: true,
        message: 'Curriculum activated. Any previously active curriculum for this program has been deactivated.',
        data:    curriculum,
      });
    }

    // Standard update (no activation change, or deactivation)
    const curriculum = await prisma.curriculum.update({
      where: { curriculumId },
      data: {
        ...(data.programId     !== undefined && { programId:     data.programId }),
        ...(data.versionLabel  !== undefined && { versionLabel:  data.versionLabel }),
        ...(data.effectiveFrom !== undefined && { effectiveFrom: data.effectiveFrom ?? null }),
        ...(data.isActive      !== undefined && { isActive:      data.isActive }),
      },
      include: {
        program: { select: { programId: true, name: true, code: true } },
      },
    });

    return NextResponse.json({
      success: true,
      message: 'Curriculum updated successfully',
      data:    curriculum,
    });
  } catch (error) {
    console.error('Update curriculum error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to update curriculum' },
      { status: 500 }
    );
  }
}

// DELETE /api/curricula?id=
export async function DELETE(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id || isNaN(parseInt(id, 10))) {
      return NextResponse.json(
        { success: false, message: 'Valid Curriculum ID required' },
        { status: 400 }
      );
    }

    const curriculumId = parseInt(id, 10);

    const existing = await prisma.curriculum.findUnique({
      where: { curriculumId },
      include: {
        _count: { select: { sections: true, curriculumCourses: true } },
      },
    });

    if (!existing) {
      return NextResponse.json(
        { success: false, message: 'Curriculum not found' },
        { status: 404 }
      );
    }

    const { sections, curriculumCourses } = existing._count;
    if (sections > 0 || curriculumCourses > 0) {
      return NextResponse.json(
        {
          success: false,
          message: `Cannot delete curriculum: it still has ${sections} section(s) and ${curriculumCourses} course mapping(s) linked to it.`,
        },
        { status: 409 }
      );
    }

    await prisma.curriculum.delete({ where: { curriculumId } });

    return NextResponse.json({
      success: true,
      message: 'Curriculum deleted successfully',
    });
  } catch (error) {
    console.error('Delete curriculum error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to delete curriculum' },
      { status: 500 }
    );
  }
}