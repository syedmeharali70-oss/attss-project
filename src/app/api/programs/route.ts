import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { programSchema, programUpdateSchema, formatZodErrors } from '@/lib/validation';

// GET /api/programs - List all programs
// Optional query params: ?departmentId=1  ?isActive=true
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const departmentId = searchParams.get('departmentId');
    const isActive     = searchParams.get('isActive');

    const where: Record<string, unknown> = {};
    if (departmentId) where.departmentId = parseInt(departmentId, 10);
    if (isActive !== null) where.isActive = isActive === 'true';

    const programs = await prisma.program.findMany({
      where,
      orderBy: [{ departmentId: 'asc' }, { name: 'asc' }],
      include: {
        department: { select: { departmentId: true, name: true, code: true } },
        _count: { select: { curricula: true } },
      },
    });

    return NextResponse.json({
      success: true,
      data: programs,
      count: programs.length,
    });
  } catch (error) {
    console.error('Get programs error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to fetch programs' },
      { status: 500 }
    );
  }
}

// POST /api/programs - Create program
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    const validation = programSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(validation.error) },
        { status: 400 }
      );
    }

    const data = validation.data;

    // code is @unique — reject duplicates
    const existing = await prisma.program.findUnique({ where: { code: data.code } });
    if (existing) {
      return NextResponse.json(
        { success: false, message: 'Program code already exists' },
        { status: 409 }
      );
    }

    // Verify department exists before creating
    const department = await prisma.department.findUnique({
      where: { departmentId: data.departmentId },
    });
    if (!department) {
      return NextResponse.json(
        { success: false, message: 'Department not found' },
        { status: 404 }
      );
    }

    const program = await prisma.program.create({
      data: {
        departmentId:   data.departmentId,
        name:           data.name,
        code:           data.code,
        totalSemesters: data.totalSemesters ?? 8,
      },
      include: {
        department: { select: { departmentId: true, name: true, code: true } },
      },
    });

    return NextResponse.json(
      { success: true, message: 'Program created successfully', data: program },
      { status: 201 }
    );
  } catch (error) {
    console.error('Create program error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to create program' },
      { status: 500 }
    );
  }
}

// PUT /api/programs?id= - Update program
export async function PUT(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id || isNaN(parseInt(id, 10))) {
      return NextResponse.json(
        { success: false, message: 'Valid Program ID required' },
        { status: 400 }
      );
    }

    const programId = parseInt(id, 10);

    const existing = await prisma.program.findUnique({ where: { programId } });
    if (!existing) {
      return NextResponse.json(
        { success: false, message: 'Program not found' },
        { status: 404 }
      );
    }

    const body = await request.json();
    const validation = programUpdateSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(validation.error) },
        { status: 400 }
      );
    }

    const data = validation.data;

    // If code is changing, check it isn't taken by another program
    if (data.code && data.code !== existing.code) {
      const duplicate = await prisma.program.findFirst({
        where: { code: data.code, NOT: { programId } },
      });
      if (duplicate) {
        return NextResponse.json(
          { success: false, message: 'Another program with this code already exists' },
          { status: 409 }
        );
      }
    }

    // If departmentId is changing, verify the new department exists
    if (data.departmentId && data.departmentId !== existing.departmentId) {
      const dept = await prisma.department.findUnique({
        where: { departmentId: data.departmentId },
      });
      if (!dept) {
        return NextResponse.json(
          { success: false, message: 'Department not found' },
          { status: 404 }
        );
      }
    }

    const program = await prisma.program.update({
      where: { programId },
      data: {
        ...(data.departmentId   !== undefined && { departmentId:   data.departmentId }),
        ...(data.name           !== undefined && { name:           data.name }),
        ...(data.code           !== undefined && { code:           data.code }),
        ...(data.totalSemesters !== undefined && { totalSemesters: data.totalSemesters }),
        ...(data.isActive       !== undefined && { isActive:       data.isActive }),
      },
      include: {
        department: { select: { departmentId: true, name: true, code: true } },
      },
    });

    return NextResponse.json({
      success: true,
      message: 'Program updated successfully',
      data: program,
    });
  } catch (error) {
    console.error('Update program error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to update program' },
      { status: 500 }
    );
  }
}

// DELETE /api/programs?id= - Hard delete with dependency guard
export async function DELETE(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id || isNaN(parseInt(id, 10))) {
      return NextResponse.json(
        { success: false, message: 'Valid Program ID required' },
        { status: 400 }
      );
    }

    const programId = parseInt(id, 10);

    const existing = await prisma.program.findUnique({
      where: { programId },
      include: { _count: { select: { curricula: true } } },
    });

    if (!existing) {
      return NextResponse.json(
        { success: false, message: 'Program not found' },
        { status: 404 }
      );
    }

    // A program that owns curricula cannot be deleted — sections depend on curricula
    if (existing._count.curricula > 0) {
      return NextResponse.json(
        {
          success: false,
          message: `Cannot delete program: it still has ${existing._count.curricula} curriculum(a) linked to it.`,
        },
        { status: 409 }
      );
    }

    await prisma.program.delete({ where: { programId } });

    return NextResponse.json({
      success: true,
      message: 'Program deleted successfully',
    });
  } catch (error) {
    console.error('Delete program error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to delete program' },
      { status: 500 }
    );
  }
}