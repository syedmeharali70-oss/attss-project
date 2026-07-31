/**
 * src/app/api/faculty-workload-policy/route.ts
 *
 * GET  /api/faculty-workload-policy
 *   Lists every faculty member alongside their FacultyWorkloadPolicy (if one
 *   exists — the relation is optional, so a faculty member with no policy
 *   row still appears, with policy fields null). Computes contractStatus
 *   server-side ('active' | 'expiring_soon' | 'expired') so filtering logic
 *   lives in exactly one place rather than being duplicated between the API
 *   and the UI. Permanent faculty (no contractEnd) are always 'active' —
 *   there is nothing for them to expire.
 *
 * PUT  /api/faculty-workload-policy?facultyId=<id>
 *   Upserts the policy for one faculty member. Upsert, not update, because
 *   FacultyWorkloadPolicy.facultyId is @unique but not every faculty member
 *   necessarily has a row yet.
 *
 * Does not modify Faculty.facultyType or Faculty.isActive — those remain
 * whatever admin surface already manages account/role data (see
 * users_page.tsx). This route only owns workload-policy fields.
 */

import { NextRequest, NextResponse } from 'next/server';
import { prisma }                    from '@/lib/prisma';
import { writeAuditLog }             from '@/lib/auditService';
import { facultyWorkloadPolicyUpdateSchema, formatZodErrors } from '@/lib/validation';

const EXPIRING_SOON_WINDOW_DAYS = 30;

type ContractStatus = 'active' | 'expiring_soon' | 'expired';

function computeContractStatus(contractEnd: Date | null): ContractStatus {
  if (!contractEnd) return 'active'; // no end date — e.g. permanent faculty, or not yet set
  const now = new Date();
  if (contractEnd < now) return 'expired';
  const msUntilExpiry = contractEnd.getTime() - now.getTime();
  const daysUntilExpiry = msUntilExpiry / (1000 * 60 * 60 * 24);
  if (daysUntilExpiry <= EXPIRING_SOON_WINDOW_DAYS) return 'expiring_soon';
  return 'active';
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const { searchParams } = new URL(request.url);
    const facultyTypeParam = searchParams.get('facultyType');
    const isActiveParam    = searchParams.get('isActive');

    const where: Record<string, unknown> = {};
    if (facultyTypeParam) where.facultyType = facultyTypeParam;
    if (isActiveParam !== null) where.isActive = isActiveParam === 'true';

    const faculty = await prisma.faculty.findMany({
      where,
      select: {
        facultyId:      true,
        employeeCode:   true,
        fullName:       true,
        designation:    true,
        facultyType:    true,
        maxWeeklyHours: true,
        isActive:       true,
        workloadPolicy: {
          select: {
            policyId:         true,
            maxWeeklyHours:   true,
            maxCoursesPerSem: true,
            contractStart:    true,
            contractEnd:      true,
            contractRef:      true,
            notes:            true,
          },
        },
      },
      orderBy: [{ fullName: 'asc' }],
    });

    const data = faculty.map((f) => {
      const contractEnd = f.workloadPolicy?.contractEnd ?? null;
      return {
        facultyId:      f.facultyId,
        employeeCode:   f.employeeCode,
        fullName:       f.fullName,
        designation:    f.designation,
        facultyType:    f.facultyType,
        isActive:       f.isActive,
        // Effective weekly-hour cap, mirroring resolveEffectiveWorkload's own
        // fallback: the policy override when set, else the faculty's base value.
        effectiveMaxWeeklyHours: f.workloadPolicy?.maxWeeklyHours ?? f.maxWeeklyHours,
        baseMaxWeeklyHours:      f.maxWeeklyHours,
        maxCoursesPerSem:        f.workloadPolicy?.maxCoursesPerSem ?? null,
        contractStart:           f.workloadPolicy?.contractStart ?? null,
        contractEnd,
        contractRef:             f.workloadPolicy?.contractRef ?? null,
        notes:                   f.workloadPolicy?.notes ?? null,
        contractStatus:          computeContractStatus(contractEnd),
      };
    });

    return NextResponse.json({ success: true, data });
  } catch (error) {
    console.error('Get faculty workload policy error:', error);
    return NextResponse.json(
      { success: false, message: 'An unexpected error occurred while loading workload policies' },
      { status: 500 },
    );
  }
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  try {
    const rawUserId = request.headers.get('x-user-id');
    const userId    = rawUserId ? parseInt(rawUserId, 10) : NaN;
    if (!rawUserId || isNaN(userId)) {
      return NextResponse.json(
        { success: false, message: 'Authentication required' },
        { status: 401 },
      );
    }

    const { searchParams } = new URL(request.url);
    const facultyIdParam = searchParams.get('facultyId');
    const facultyId = facultyIdParam ? parseInt(facultyIdParam, 10) : NaN;
    if (!facultyIdParam || isNaN(facultyId)) {
      return NextResponse.json(
        { success: false, message: 'A valid facultyId query parameter is required' },
        { status: 400 },
      );
    }

    const faculty = await prisma.faculty.findUnique({
      where:  { facultyId },
      select: { facultyId: true, fullName: true },
    });
    if (!faculty) {
      return NextResponse.json(
        { success: false, message: `Faculty #${facultyId} not found` },
        { status: 404 },
      );
    }

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, message: 'Request body must be valid JSON' },
        { status: 400 },
      );
    }

    const parsed = facultyWorkloadPolicyUpdateSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(parsed.error) },
        { status: 400 },
      );
    }

    const patch = parsed.data;

    const policy = await prisma.facultyWorkloadPolicy.upsert({
      where:  { facultyId },
      update: {
        ...(patch.maxWeeklyHours   !== undefined && { maxWeeklyHours:   patch.maxWeeklyHours }),
        ...(patch.maxCoursesPerSem !== undefined && { maxCoursesPerSem: patch.maxCoursesPerSem }),
        ...(patch.contractStart    !== undefined && { contractStart:    patch.contractStart }),
        ...(patch.contractEnd      !== undefined && { contractEnd:      patch.contractEnd }),
        ...(patch.contractRef      !== undefined && { contractRef:      patch.contractRef }),
        ...(patch.notes            !== undefined && { notes:            patch.notes }),
      },
      create: {
        facultyId,
        maxWeeklyHours:   patch.maxWeeklyHours   ?? null,
        maxCoursesPerSem: patch.maxCoursesPerSem ?? null,
        contractStart:    patch.contractStart    ?? null,
        contractEnd:      patch.contractEnd      ?? null,
        contractRef:      patch.contractRef      ?? null,
        notes:            patch.notes            ?? null,
      },
    });

    await writeAuditLog({
      entityType:  'faculty_workload_policy',
      entityId:    facultyId,
      action:      'manual_edit',
      performedBy: userId,
      newValue:    patch,
    });

    return NextResponse.json({
      success: true,
      data: {
        facultyId,
        contractStatus: computeContractStatus(policy.contractEnd),
        ...policy,
      },
    });
  } catch (error) {
    console.error('Update faculty workload policy error:', error);
    return NextResponse.json(
      { success: false, message: 'An unexpected error occurred while saving the workload policy' },
      { status: 500 },
    );
  }
}