import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { hashPassword, createErrorResponse } from '@/lib/auth';
import {
  facultyCreateSchema,
  facultyUpdateSchema,
  formatZodErrors,
} from '@/lib/validation';

// GET /api/faculty
// Optional: ?facultyType=permanent  ?isActive=true  ?departmentId=1
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const facultyTypeParam  = searchParams.get('facultyType');
    const isActive          = searchParams.get('isActive');
    const departmentIdParam = searchParams.get('departmentId');

    // Fix 2: validate facultyType before passing to Prisma.
    // An unrecognised value causes PrismaClientValidationError (500) — return 400 instead.
    const VALID_FACULTY_TYPES = ['permanent', 'visiting', 'contractual'] as const;
    type ValidFacultyType = typeof VALID_FACULTY_TYPES[number];

    if (facultyTypeParam !== null && !VALID_FACULTY_TYPES.includes(facultyTypeParam as ValidFacultyType)) {
      return NextResponse.json(
        {
          success: false,
          message: `Invalid facultyType. Must be one of: ${VALID_FACULTY_TYPES.join(', ')}`,
        },
        { status: 400 }
      );
    }

    // Fix 3: validate departmentId before passing to Prisma.
    // parseInt('abc') = NaN; passing NaN as a Prisma Int throws a 500.
    let validDepartmentId: number | null = null;
    if (departmentIdParam !== null) {
      const parsed = parseInt(departmentIdParam, 10);
      if (isNaN(parsed) || parsed <= 0) {
        return NextResponse.json(
          { success: false, message: 'departmentId must be a positive integer' },
          { status: 400 }
        );
      }
      validDepartmentId = parsed;
    }

    const where: Record<string, unknown> = {};
    if (facultyTypeParam !== null) where.facultyType = facultyTypeParam;
    if (isActive !== null)         where.isActive    = isActive === 'true';
    if (validDepartmentId !== null) {
      where.facultyDepartments = {
        some: { departmentId: validDepartmentId },
      };
    }

    const faculty = await prisma.faculty.findMany({
      where,
      orderBy: { fullName: 'asc' },
      include: {
        user: { select: { userId: true, email: true, isActive: true } },
        workloadPolicy: true,
        facultyDepartments: {
          where:   { isPrimary: true },
          include: { department: { select: { departmentId: true, name: true, code: true } } },
          take:    1,
        },
        _count: {
          select: {
            courseExpertise:          true,
            facultyDepartments:       true,
            availability:             true,
            timetableEntries:         true,
            sectionCourseAssignments: true,
          },
        },
      },
    });

    return NextResponse.json({
      success: true,
      data:    faculty,
      count:   faculty.length,
    });
  } catch (error) {
    console.error('Get faculty error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to fetch faculty' },
      { status: 500 }
    );
  }
}

// ==========================================
// ➕ POST /api/faculty
// Creates User + Faculty + Workload Policy atomically
// ==========================================
export async function POST(request: NextRequest) {
  try {
    // ── Auth ──────────────────────────────────────────────────────────────────
    const role = request.headers.get('x-user-role');
    if (role !== 'ADMIN') {
      return NextResponse.json(
        createErrorResponse('Access denied. Admin role required.', 403),
        { status: 403 },
      );
    }

    const body = await request.json();

    const validation = facultyCreateSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(validation.error) },
        { status: 400 }
      );
    }

    const data = validation.data;

    // Pre-check email uniqueness for a clear 409
    const existingUser = await prisma.user.findUnique({
      where: { email: data.email.toLowerCase() },
    });
    if (existingUser) {
      return NextResponse.json(
        { success: false, message: 'A user with this email already exists' },
        { status: 409 }
      );
    }

    // Pre-check employeeCode uniqueness
    const existingCode = await prisma.faculty.findUnique({
      where: { employeeCode: data.employeeCode },
    });
    if (existingCode) {
      return NextResponse.json(
        { success: false, message: 'Employee code already exists' },
        { status: 409 }
      );
    }

    // Verify initial department exists if provided
    if (data.departmentId) {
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

    const passwordHash = await hashPassword(data.password);

    // Derive sensible workload policy defaults from facultyType
    const policyDefaults = {
      permanent:   { maxWeeklyHours: null, maxCoursesPerSem: null, contractStart: null, contractEnd: null },
      visiting:    { maxWeeklyHours: data.maxWeeklyHours, maxCoursesPerSem: 2, contractStart: new Date(), contractEnd: null },
      contractual: { maxWeeklyHours: data.maxWeeklyHours, maxCoursesPerSem: 3, contractStart: new Date(), contractEnd: null },
    };
    const policy = policyDefaults[data.facultyType] ?? policyDefaults.permanent;

    const result = await prisma.$transaction(async (tx) => {
      // 1. Create the User account
      const user = await tx.user.create({
        data: {
          name:         data.fullName,
          email:        data.email.toLowerCase(),
          passwordHash,
          role:         'faculty',
          isActive:     true,
        },
      });

      // 2. Create the Faculty record
      const faculty = await tx.faculty.create({
        data: {
          userId:        user.userId,
          employeeCode:  data.employeeCode.trim().toUpperCase(),
          fullName:      data.fullName,
          designation:   data.designation ?? null,
          maxWeeklyHours: data.maxWeeklyHours,
          facultyType:   data.facultyType,
          isActive:      true,
        },
      });

      // 3. Create FacultyWorkloadPolicy with type-appropriate defaults
      await tx.facultyWorkloadPolicy.create({
        data: {
          facultyId:       faculty.facultyId,
          maxWeeklyHours:  policy.maxWeeklyHours,
          maxCoursesPerSem: policy.maxCoursesPerSem,
          contractStart:   policy.contractStart,
          contractEnd:     policy.contractEnd,
        },
      });

      // 4. Optionally assign to initial department as primary
      if (data.departmentId) {
        await tx.facultyDepartment.create({
          data: {
            facultyId:    faculty.facultyId,
            departmentId: data.departmentId,
            isPrimary:    true,
            joinedAt:     new Date(),
          },
        });
      }

      return faculty;
    });

    // Re-fetch with full includes for the response
    const faculty = await prisma.faculty.findUnique({
      where: { facultyId: result.facultyId },
      include: {
        user:           { select: { userId: true, email: true, isActive: true } },
        workloadPolicy: true,
        facultyDepartments: {
          where:   { isPrimary: true },
          include: { department: { select: { departmentId: true, name: true, code: true } } },
          take:    1,
        },
        _count: {
          select: {
            courseExpertise:          true,
            facultyDepartments:       true,
            availability:             true,
            timetableEntries:         true,
            sectionCourseAssignments: true,
          },
        },
      },
    });

    return NextResponse.json(
      { success: true, message: 'Faculty member created successfully', data: faculty },
      { status: 201 }
    );
  } catch (error: any) {
    if (error?.code === 'P2002') {
      return NextResponse.json(
        { success: false, message: 'A faculty member with this email or employee code already exists' },
        { status: 409 }
      );
    }
    console.error('Create faculty error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to create faculty member' },
      { status: 500 }
    );
  }
}

// ==========================================
// 🔄 PUT /api/faculty?id=
// ==========================================
export async function PUT(request: NextRequest) {
  try {
    // ── Auth ──────────────────────────────────────────────────────────────────
    const role = request.headers.get('x-user-role');
    if (role !== 'ADMIN') {
      return NextResponse.json(
        createErrorResponse('Access denied. Admin role required.', 403),
        { status: 403 },
      );
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id || isNaN(parseInt(id, 10))) {
      return NextResponse.json(
        { success: false, message: 'Valid Faculty ID required' },
        { status: 400 }
      );
    }

    const facultyId = parseInt(id, 10);

    const existing = await prisma.faculty.findUnique({ where: { facultyId } });
    if (!existing) {
      return NextResponse.json(
        { success: false, message: 'Faculty member not found' },
        { status: 404 }
      );
    }

    const body = await request.json();
    const validation = facultyUpdateSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(validation.error) },
        { status: 400 }
      );
    }

    const data = validation.data;

    // Check employeeCode uniqueness if changing
    const normalizedCode = data.employeeCode !== undefined
      ? data.employeeCode.trim().toUpperCase()
      : undefined;

    if (normalizedCode !== undefined && normalizedCode !== existing.employeeCode) {
      const duplicate = await prisma.faculty.findFirst({
        where: { employeeCode: normalizedCode, NOT: { facultyId } },
      });
      if (duplicate) {
        return NextResponse.json(
          { success: false, message: 'Another faculty member with this employee code already exists' },
          { status: 409 }
        );
      }
    }

    // Update faculty and sync user activity condition
    await prisma.$transaction(async (tx) => {
      await tx.faculty.update({
        where: { facultyId },
        data: {
          ...(normalizedCode !== undefined && { employeeCode: normalizedCode }),
          ...(data.fullName       !== undefined && { fullName:       data.fullName }),
          ...(data.designation    !== undefined && { designation:    data.designation ?? null }),
          ...(data.maxWeeklyHours !== undefined && { maxWeeklyHours: data.maxWeeklyHours }),
          ...(data.facultyType    !== undefined && { facultyType:    data.facultyType }),
          ...(data.isActive       !== undefined && { isActive:       data.isActive }),
        },
      });

      // Keep User.isActive in sync with Faculty.isActive
      if (data.isActive !== undefined) {
        await tx.user.update({
          where: { userId: existing.userId },
          data:  { isActive: data.isActive },
        });
      }
    });

    // Re-fetch with full includes
    const result = await prisma.faculty.findUnique({
      where: { facultyId },
      include: {
        user:           { select: { userId: true, email: true, isActive: true } },
        workloadPolicy: true,
        facultyDepartments: {
          where:   { isPrimary: true },
          include: { department: { select: { departmentId: true, name: true, code: true } } },
          take:    1,
        },
        _count: {
          select: {
            courseExpertise:          true,
            facultyDepartments:       true,
            availability:             true,
            timetableEntries:         true,
            sectionCourseAssignments: true,
          },
        },
      },
    });

const typeChanged = data.facultyType !== undefined && data.facultyType !== existing.facultyType;

    return NextResponse.json({
      success: true,
      message: typeChanged
        ? 'Faculty member updated. Faculty type changed — please review the workload policy for this member to ensure scheduling constraints are still correct.'
        : 'Faculty member updated successfully',
      data:    result,
    });
  } catch (error) {
    console.error('Update faculty error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to update faculty member' },
      { status: 500 }
    );
  }
}

// ==========================================
// ❌ DELETE /api/faculty?id=
// Hard delete with dependency guard, cascades structural items
// ==========================================
export async function DELETE(request: NextRequest) {
  try {
    // ── Auth ──────────────────────────────────────────────────────────────────
    const role = request.headers.get('x-user-role');
    if (role !== 'ADMIN') {
      return NextResponse.json(
        createErrorResponse('Access denied. Admin role required.', 403),
        { status: 403 },
      );
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id || isNaN(parseInt(id, 10))) {
      return NextResponse.json(
        { success: false, message: 'Valid Faculty ID required' },
        { status: 400 }
      );
    }

    const facultyId = parseInt(id, 10);

    const existing = await prisma.faculty.findUnique({
      where: { facultyId },
      include: {
        _count: {
          select: {
            timetableEntries:         true,
            sectionCourseAssignments: true,
            hodOfDepartments:         true,
          },
        },
      },
    });

    if (!existing) {
      return NextResponse.json(
        { success: false, message: 'Faculty member not found' },
        { status: 404 }
      );
    }

    const c = existing._count;
    const blockers: string[] = [];
    if (c.timetableEntries         > 0) blockers.push(`${c.timetableEntries} timetable entry/entries`);
    if (c.sectionCourseAssignments > 0) blockers.push(`${c.sectionCourseAssignments} section assignment(s)`);
    if (c.hodOfDepartments         > 0) blockers.push(`HOD of ${c.hodOfDepartments} department(s)`);

    if (blockers.length > 0) {
      return NextResponse.json(
        {
          success: false,
          message: `Cannot delete faculty member: they are linked to ${blockers.join(', ')}.`,
        },
        { status: 409 }
      );
    }

    await prisma.$transaction(async (tx) => {
      // Delete personal/junction data first (FK order validation safety)
      await tx.facultyAvailability.deleteMany({   where: { facultyId } });
      await tx.facultyCourseExpertise.deleteMany({ where: { facultyId } });
      await tx.facultyDepartment.deleteMany({     where: { facultyId } });
      await tx.facultyWorkloadPolicy.deleteMany({ where: { facultyId } });

      // Delete the Faculty record
      await tx.faculty.delete({ where: { facultyId } });

      // Deactivate the linked User to preserve logs instead of raw deletion
      await tx.user.update({
        where: { userId: existing.userId },
        data:  { isActive: false },
      });
    });

    return NextResponse.json({
      success: true,
      message: 'Faculty member deleted successfully. Their login account has been deactivated.',
    });
  } catch (error) {
    console.error('Delete faculty error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to delete faculty member' },
      { status: 500 }
    );
  }
}