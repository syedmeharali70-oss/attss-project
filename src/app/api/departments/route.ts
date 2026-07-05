import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { departmentSchema, departmentUpdateSchema, formatZodErrors } from '@/lib/validation';

// GET /api/departments - List all departments
export async function GET(request: NextRequest) {
  try {
    const department = await prisma.department.findMany({
      orderBy: { name: 'asc' },
      include: {
        _count: {
          select: { programs: true, courses: true, facultyDepartments: true },
        },
      },
    });

    return NextResponse.json({
      success: true,
      data: department,
      count: department.length,
    });
  } catch (error) {
    console.error('Get departments error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to fetch departments' },
      { status: 500 }
    );
  }
}

// POST /api/departments - Create department
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    const validation = departmentSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(validation.error) },
        { status: 400 }
      );
    }

    const data = validation.data;

    // Department code is unique in the schema — reject duplicates with a clear 409
    const existing = await prisma.department.findUnique({
      where: { code: data.code },
    });

    if (existing) {
      return NextResponse.json(
        { success: false, message: 'Department code already exists' },
        { status: 409 }
      );
    }

    const department = await prisma.department.create({
      data: {
        name: data.name,
        code: data.code,
        ...(data.hodFacultyId != null && { hodFacultyId: data.hodFacultyId }),
      },
    });

    return NextResponse.json(
      { success: true, message: 'Department created successfully', data: department },
      { status: 201 }
    );
  } catch (error) {
    console.error('Create department error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to create department' },
      { status: 500 }
    );
  }
}

// PUT /api/departments?id= - Update department
export async function PUT(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id || isNaN(parseInt(id))) {
      return NextResponse.json(
        { success: false, message: 'Valid Department ID required' },
        { status: 400 }
      );
    }

    const departmentId = parseInt(id);

    const existingDepartment = await prisma.department.findUnique({
      where: { departmentId },
    });

    if (!existingDepartment) {
      return NextResponse.json(
        { success: false, message: 'Department not found' },
        { status: 404 }
      );
    }

    const body = await request.json();

    const validation = departmentUpdateSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(validation.error) },
        { status: 400 }
      );
    }

    const data = validation.data;

    // If code is changing, ensure the new code isn't taken by another department
    if (data.code && data.code !== existingDepartment.code) {
      const duplicate = await prisma.department.findFirst({
        where: { code: data.code, NOT: { departmentId } },
      });

      if (duplicate) {
        return NextResponse.json(
          { success: false, message: 'Another department with this code already exists' },
          { status: 409 }
        );
      }
    }

    const department = await prisma.department.update({
      where: { departmentId },
      data: {
        ...(data.name !== undefined && { name: data.name }),
        ...(data.code !== undefined && { code: data.code }),
        ...(data.hodFacultyId !== undefined && { hodFacultyId: data.hodFacultyId }),
      },
    });

    return NextResponse.json({
      success: true,
      message: 'Department updated successfully',
      data: department,
    });
  } catch (error) {
    console.error('Update department error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to update department' },
      { status: 500 }
    );
  }
}

// DELETE /api/departments?id= - Hard delete with dependency guard
export async function DELETE(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id || isNaN(parseInt(id))) {
      return NextResponse.json(
        { success: false, message: 'Valid Department ID required' },
        { status: 400 }
      );
    }

    const departmentId = parseInt(id);

    const existingDepartment = await prisma.department.findUnique({
      where: { departmentId },
      include: {
        _count: {
          select: { programs: true, courses: true, facultyDepartments: true },
        },
      },
    });

    if (!existingDepartment) {
      return NextResponse.json(
        { success: false, message: 'Department not found' },
        { status: 404 }
      );
    }

    // Dependency guard: a department owning programs, courses, or faculty
    // links cannot be deleted (no isActive column — this is a hard delete).
    const { programs, courses, facultyDepartments } = existingDepartment._count;
    if (programs > 0 || courses > 0 || facultyDepartments > 0) {
      return NextResponse.json(
        {
          success: false,
          message: `Cannot delete department: it is still linked to ${programs} program(s), ${courses} course(s), and ${facultyDepartments} faculty record(s).`,
        },
        { status: 409 }
      );
    }

    await prisma.department.delete({ where: { departmentId } });

    return NextResponse.json({
      success: true,
      message: 'Department deleted successfully',
    });
  } catch (error) {
    console.error('Delete department error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to delete department' },
      { status: 500 }
    );
  }
}