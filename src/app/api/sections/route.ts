import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { sectionSchema, formatZodErrors } from '@/lib/validation';

// GET /api/sections - List all sections
export async function GET(request: NextRequest) {
  try {
    const userRole = request.headers.get('x-user-role');
    
    // 🛡️ Secure Authentication Shield
    if (!userRole || !['ADMIN', 'FACULTY', 'STUDENT'].includes(userRole)) {
      return NextResponse.json(
        { success: false, message: 'Authentication verification required' },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);
    const isActive = searchParams.get('isActive');
    const program = searchParams.get('program');
    const semester = searchParams.get('semester');

    const where: any = {};
    if (isActive !== null) where.isActive = isActive === 'true';
    if (program) where.program = program;
    if (semester) where.semester = parseInt(semester);

    const sections = await prisma.section.findMany({
      where,
      orderBy: [
        { program: 'asc' },
        { semester: 'asc' },
        { sectionName: 'asc' }
      ],
      include: {
        sectionCourses: { 
          include: {
            course: true,
            assignedFaculty: { // 🛠️ FIXED: 'faculty' ko replace kiya 'assignedFaculty' se schema k mutabiq
              include: {
                user: {
                  select: { name: true }
                }
              }
            }
          }
        },
        timetables: { 
          where: { isActive: true },
          include: {
            course: true,
            room: true,
            faculty: {
              include: {
                user: {
                  select: { name: true }
                }
              }
            }
          }
        }
      }
    });

    return NextResponse.json({
      success: true,
      data: sections,
      count: sections.length
    });
  } catch (error) {
    console.error('Get sections error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to fetch sections array layers' },
      { status: 500 }
    );
  }
}

// POST /api/sections - Create section
export async function POST(request: NextRequest) {
  try {
    const userRole = request.headers.get('x-user-role');
    
    if (userRole !== 'ADMIN') {
      return NextResponse.json(
        { success: false, message: 'Admin access authentication required' },
        { status: 403 }
      );
    }

    const body = await request.json();
    
    const validation = sectionSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { 
          success: false, 
          message: 'Validation failed',
          errors: formatZodErrors(validation.error)
        },
        { status: 400 }
      );
    }

    const data = validation.data;

    // Check duplicate section name in the same program and semester
    const existing = await prisma.section.findFirst({
      where: {
        sectionName: data.sectionName,
        program: data.program,
        semester: data.semester
      }
    });

    if (existing) {
      return NextResponse.json(
        { success: false, message: 'Section already exists for this program and semester' },
        { status: 409 }
      );
    }

    const section = await prisma.section.create({
      data: {
        sectionName: data.sectionName,
        program: data.program,
        semester: data.semester,
        strength: data.strength,
        shift: data.shift,
      }
    });

    return NextResponse.json({
      success: true,
      message: 'Section created successfully',
      data: section
    }, { status: 201 });
  } catch (error) {
    console.error('Create section error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to create section' },
      { status: 500 }
    );
  }
}

// PUT /api/sections - Update section
export async function PUT(request: NextRequest) {
  try {
    const userRole = request.headers.get('x-user-role');
    
    if (userRole !== 'ADMIN') {
      return NextResponse.json(
        { success: false, message: 'Admin access required' },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    
    if (!id || isNaN(parseInt(id))) {
      return NextResponse.json(
        { success: false, message: 'Valid Section ID required' },
        { status: 400 }
      );
    }

    const existingSection = await prisma.section.findUnique({
      where: { id: parseInt(id) }
    });

    if (!existingSection) {
      return NextResponse.json(
        { success: false, message: 'Section not found' },
        { status: 404 }
      );
    }

    const body = await request.json();

    const validation = sectionSchema.partial().safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { 
          success: false, 
          message: 'Validation failed',
          errors: formatZodErrors(validation.error)
        },
        { status: 400 }
      );
    }

    const data = validation.data;

    if (data.sectionName !== undefined || data.program !== undefined || data.semester !== undefined) {
      const targetName = data.sectionName ?? existingSection.sectionName;
      const targetProgram = data.program ?? existingSection.program;
      const targetSemester = data.semester ?? existingSection.semester;

      const duplicate = await prisma.section.findFirst({
        where: {
          sectionName: targetName,
          program: targetProgram,
          semester: targetSemester,
          NOT: { id: parseInt(id) }
        }
      });

      if (duplicate) {
        return NextResponse.json(
          { success: false, message: 'Another section with this name already exists in target program/semester' },
          { status: 409 }
        );
      }
    }

    const section = await prisma.section.update({
      where: { id: parseInt(id) },
      data: {
        ...(data.sectionName && { sectionName: data.sectionName }),
        ...(data.program && { program: data.program }),
        ...(data.semester && { semester: data.semester }),
        ...(data.strength && { strength: data.strength }),
        ...(data.shift && { shift: data.shift }),
        ...(body.isActive !== undefined && { isActive: body.isActive }),
      }
    });

    return NextResponse.json({
      success: true,
      message: 'Section updated successfully',
      data: section
    });
  } catch (error) {
    console.error('Update section error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to update section' },
      { status: 500 }
    );
  }
}

// DELETE /api/sections - Soft delete
export async function DELETE(request: NextRequest) {
  try {
    const userRole = request.headers.get('x-user-role');
    
    if (userRole !== 'ADMIN') {
      return NextResponse.json(
        { success: false, message: 'Admin access required' },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(searchParams); // Handled mapping query string securely
    const id = searchParams.get('id');
    
    if (!id || isNaN(parseInt(id))) {
      return NextResponse.json(
        { success: false, message: 'Valid Section ID required' },
        { status: 400 }
      );
    }

    const existingSection = await prisma.section.findUnique({
      where: { id: parseInt(id) }
    });

    if (!existingSection) {
      return NextResponse.json(
        { success: false, message: 'Section not found' },
        { status: 404 }
      );
    }

    const activeTimetable = await prisma.timetable.findFirst({
      where: {
        sectionId: parseInt(id),
        isActive: true
      }
    });

    if (activeTimetable) {
      return NextResponse.json(
        { success: false, message: 'Cannot deactivate section with active timetable schedules' },
        { status: 409 }
      );
    }

    const section = await prisma.section.update({
      where: { id: parseInt(id) },
      data: { isActive: false }
    });

    return NextResponse.json({
      success: true,
      message: 'Section deactivated successfully',
      data: section
    });
  } catch (error) {
    console.error('Delete section error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to delete section' },
      { status: 500 }
    );
  }
}