import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { sectionSchema, sectionUpdateSchema, formatZodErrors } from '@/lib/validation';

// GET /api/sections
// Optional: ?curriculumId=1  ?semesterNumber=3  ?isActive=true  ?termId=2
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const curriculumIdParam   = searchParams.get('curriculumId');
    const semesterNumberParam = searchParams.get('semesterNumber');
    const isActive            = searchParams.get('isActive');
    const termIdParam         = searchParams.get('termId'); // NEW (Milestone 2)

    let validCurriculumId: number | null = null;
    if (curriculumIdParam !== null) {
      const parsed = parseInt(curriculumIdParam, 10);
      if (isNaN(parsed) || parsed <= 0) {
        return NextResponse.json(
          { success: false, message: 'curriculumId must be a positive integer' },
          { status: 400 }
        );
      }
      validCurriculumId = parsed;
    }

    let validSemesterNumber: number | null = null;
    if (semesterNumberParam !== null) {
      const parsed = parseInt(semesterNumberParam, 10);
      if (isNaN(parsed) || parsed <= 0) {
        return NextResponse.json(
          { success: false, message: 'semesterNumber must be a positive integer' },
          { status: 400 }
        );
      }
      validSemesterNumber = parsed;
    }

    // NEW (Milestone 2): optional termId filter — accepts a literal "null"
    // to explicitly find unscoped/legacy sections (termId IS NULL), since
    // that's a meaningfully different query than "no filter applied".
    let termIdFilter: number | null | undefined = undefined;
    if (termIdParam !== null) {
      if (termIdParam === 'null') {
        termIdFilter = null;
      } else {
        const parsed = parseInt(termIdParam, 10);
        if (isNaN(parsed) || parsed <= 0) {
          return NextResponse.json(
            { success: false, message: 'termId must be a positive integer or the literal "null"' },
            { status: 400 }
          );
        }
        termIdFilter = parsed;
      }
    }

    const where: Record<string, unknown> = {};
    if (validCurriculumId !== null)   where.curriculumId   = validCurriculumId;
    if (validSemesterNumber !== null) where.semesterNumber = validSemesterNumber;
    if (isActive !== null)            where.isActive       = isActive === 'true';
    if (termIdFilter !== undefined)   where.termId         = termIdFilter;

    const sections = await prisma.section.findMany({
      where,
      orderBy: [
        { curriculumId:  'asc' },
        { semesterNumber: 'asc' },
        { sectionLabel:  'asc' },
      ],
      include: {
        curriculum: {
          select: {
            curriculumId: true,
            versionLabel: true,
            program: { select: { programId: true, name: true, code: true } },
          },
        },
        // NEW (Milestone 2): surface the term so the sections list can
        // display which term each section belongs to.
        term: {
          select: { termId: true, label: true, isCurrent: true },
        },
        _count: {
          select: {
            timetableEntries:         true,
            sectionCourseAssignments: true,
          },
        },
      },
    });

    return NextResponse.json({
      success: true,
      data:    sections,
      count:   sections.length,
    });
  } catch (error) {
    console.error('Get sections error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to fetch sections' },
      { status: 500 }
    );
  }
}

// POST /api/sections
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    const validation = sectionSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(validation.error) },
        { status: 400 }
      );
    }

    const data = validation.data;

    // Verify curriculum exists and fetch program for semesterNumber validation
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

    // semesterNumber must not exceed the program's total semesters —
    // same business rule as CurriculumCourse.
    if (data.semesterNumber > curriculum.program.totalSemesters) {
      return NextResponse.json(
        {
          success: false,
          message: `Semester number ${data.semesterNumber} exceeds this program's total semesters (${curriculum.program.totalSemesters})`,
        },
        { status: 400 }
      );
    }

    // NEW (Milestone 2): if a termId was provided, verify it exists.
    // Fails clearly rather than silently creating a section with a
    // dangling reference that would only surface as a confusing
    // Prisma error.
    if (data.termId != null) {
      const term = await prisma.academicTerm.findUnique({
        where: { termId: data.termId },
        select: { termId: true },
      });
      if (!term) {
        return NextResponse.json(
          { success: false, message: `Academic term #${data.termId} not found` },
          { status: 404 }
        );
      }
    }

    // Composite uniqueness: [curriculumId, semesterNumber, sectionLabel]
    const existing = await prisma.section.findFirst({
      where: {
        curriculumId:  data.curriculumId,
        semesterNumber: data.semesterNumber,
        sectionLabel:  data.sectionLabel,
      },
    });
    if (existing) {
      return NextResponse.json(
        {
          success: false,
          message: `Section "${data.sectionLabel}" already exists for semester ${data.semesterNumber} in this curriculum`,
        },
        { status: 409 }
      );
    }

    try {
      const section = await prisma.section.create({
        data: {
          curriculumId:   data.curriculumId,
          semesterNumber: data.semesterNumber,
          sectionLabel:   data.sectionLabel,
          enrollmentCount: data.enrollmentCount,
          shift:           data.shift,
          termId:          data.termId ?? null, // NEW (Milestone 2)
        },
        include: {
          curriculum: {
            select: {
              curriculumId: true,
              versionLabel: true,
              program: { select: { programId: true, name: true, code: true } },
            },
          },
          term: {
            select: { termId: true, label: true, isCurrent: true },
          },
        },
      });

      return NextResponse.json(
        { success: true, message: 'Section created successfully', data: section },
        { status: 201 }
      );
    } catch (e: any) {
      if (e?.code === 'P2002') {
        return NextResponse.json(
          {
            success: false,
            message: `Section "${data.sectionLabel}" already exists for semester ${data.semesterNumber} in this curriculum`,
          },
          { status: 409 }
        );
      }
      throw e;
    }
  } catch (error) {
    console.error('Create section error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to create section' },
      { status: 500 }
    );
  }
}

// PUT /api/sections?id=
export async function PUT(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id || isNaN(parseInt(id, 10)) || parseInt(id, 10) <= 0) {
      return NextResponse.json(
        { success: false, message: 'Valid Section ID required' },
        { status: 400 }
      );
    }

    const sectionId = parseInt(id, 10);

    const existing = await prisma.section.findUnique({ where: { sectionId } });
    if (!existing) {
      return NextResponse.json(
        { success: false, message: 'Section not found' },
        { status: 404 }
      );
    }

    const body = await request.json();
    const validation = sectionUpdateSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(validation.error) },
        { status: 400 }
      );
    }

    const data = validation.data;

    // Resolve effective values after patch for cross-field checks
    const targetCurriculumId   = data.curriculumId   ?? existing.curriculumId;
    const targetSemesterNumber = data.semesterNumber ?? existing.semesterNumber;
    const targetSectionLabel   = data.sectionLabel   ?? existing.sectionLabel;

    // If curriculumId is changing, verify the new curriculum exists and
    // re-validate semesterNumber against the new program's totalSemesters
    if (data.curriculumId !== undefined && data.curriculumId !== existing.curriculumId) {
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
      if (targetSemesterNumber > curriculum.program.totalSemesters) {
        return NextResponse.json(
          {
            success: false,
            message: `Semester number ${targetSemesterNumber} exceeds this program's total semesters (${curriculum.program.totalSemesters})`,
          },
          { status: 400 }
        );
      }
    } else if (data.semesterNumber !== undefined) {
      // semesterNumber changing but curriculum is the same — validate against
      // the existing curriculum's program
      const curriculum = await prisma.curriculum.findUnique({
        where: { curriculumId: existing.curriculumId },
        include: { program: { select: { totalSemesters: true } } },
      });
      if (curriculum && targetSemesterNumber > curriculum.program.totalSemesters) {
        return NextResponse.json(
          {
            success: false,
            message: `Semester number ${targetSemesterNumber} exceeds this program's total semesters (${curriculum.program.totalSemesters})`,
          },
          { status: 400 }
        );
      }
    }

    // NEW (Milestone 2): if termId is being changed, verify the new term exists.
    if (data.termId !== undefined && data.termId !== null && data.termId !== existing.termId) {
      const term = await prisma.academicTerm.findUnique({
        where: { termId: data.termId },
        select: { termId: true },
      });
      if (!term) {
        return NextResponse.json(
          { success: false, message: `Academic term #${data.termId} not found` },
          { status: 404 }
        );
      }
    }

    // Composite uniqueness check if any of the three PK-equivalent fields changed
    if (
      data.curriculumId   !== undefined ||
      data.semesterNumber !== undefined ||
      data.sectionLabel   !== undefined
    ) {
      const duplicate = await prisma.section.findFirst({
        where: {
          curriculumId:   targetCurriculumId,
          semesterNumber: targetSemesterNumber,
          sectionLabel:   targetSectionLabel,
          NOT: { sectionId },
        },
      });
      if (duplicate) {
        return NextResponse.json(
          {
            success: false,
            message: `Section "${targetSectionLabel}" already exists for semester ${targetSemesterNumber} in the target curriculum`,
          },
          { status: 409 }
        );
      }
    }

    try {
      const section = await prisma.section.update({
        where: { sectionId },
        data: {
          ...(data.curriculumId   !== undefined && { curriculumId:   data.curriculumId }),
          ...(data.semesterNumber !== undefined && { semesterNumber: data.semesterNumber }),
          ...(data.sectionLabel   !== undefined && { sectionLabel:   data.sectionLabel }),
          ...(data.enrollmentCount !== undefined && { enrollmentCount: data.enrollmentCount }),
          ...(data.shift          !== undefined && { shift:          data.shift }),
          ...(data.termId         !== undefined && { termId:         data.termId }), // NEW (Milestone 2)
          ...(data.isActive       !== undefined && { isActive:       data.isActive }),
        },
        include: {
          curriculum: {
            select: {
              curriculumId: true,
              versionLabel: true,
              program: { select: { programId: true, name: true, code: true } },
            },
          },
          term: {
            select: { termId: true, label: true, isCurrent: true },
          },
        },
      });

      return NextResponse.json({
        success: true,
        message: 'Section updated successfully',
        data:    section,
      });
    } catch (e: any) {
      if (e?.code === 'P2002') {
        return NextResponse.json(
          {
            success: false,
            message: `Section "${targetSectionLabel}" already exists for semester ${targetSemesterNumber} in the target curriculum`,
          },
          { status: 409 }
        );
      }
      throw e;
    }
  } catch (error) {
    console.error('Update section error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to update section' },
      { status: 500 }
    );
  }
}

// DELETE /api/sections?id= — hard delete with dependency guard
export async function DELETE(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id || isNaN(parseInt(id, 10)) || parseInt(id, 10) <= 0) {
      return NextResponse.json(
        { success: false, message: 'Valid Section ID required' },
        { status: 400 }
      );
    }

    const sectionId = parseInt(id, 10);

    const existing = await prisma.section.findUnique({
      where: { sectionId },
      include: {
        _count: {
          select: {
            timetableEntries:         true,
            sectionCourseAssignments: true,
          },
        },
      },
    });

    if (!existing) {
      return NextResponse.json(
        { success: false, message: 'Section not found' },
        { status: 404 }
      );
    }

    const c = existing._count;
    const blockers: string[] = [];
    if (c.timetableEntries         > 0) blockers.push(`${c.timetableEntries} timetable entry/entries`);
    if (c.sectionCourseAssignments > 0) blockers.push(`${c.sectionCourseAssignments} section assignment(s)`);

    if (blockers.length > 0) {
      return NextResponse.json(
        {
          success: false,
          message: `Cannot delete section: it is still linked to ${blockers.join(', ')}.`,
        },
        { status: 409 }
      );
    }

    try {
      await prisma.section.delete({ where: { sectionId } });
    } catch (e: any) {
      // P2003: a timetable or section assignment was created in the race
      // window between the _count check and this delete.
      if (e?.code === 'P2003') {
        return NextResponse.json(
          {
            success: false,
            message: 'Cannot delete section: it was just assigned in a schedule. Please refresh and try again.',
          },
          { status: 409 }
        );
      }
      throw e;
    }

    return NextResponse.json({
      success: true,
      message: 'Section deleted successfully',
    });
  } catch (error) {
    console.error('Delete section error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to delete section' },
      { status: 500 }
    );
  }
}