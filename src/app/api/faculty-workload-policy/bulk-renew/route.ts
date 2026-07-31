/**
 * src/app/api/faculty-workload-policy/bulk-renew/route.ts
 *
 * POST /api/faculty-workload-policy/bulk-renew
 *
 * Renews the contractEnd date for multiple faculty members in one action,
 * applying the same new date to every selected faculty member.
 *
 * Uses upsert, not updateMany: every selected faculty member receives a
 * consistent outcome — either their existing policy's contractEnd is
 * updated, or a new policy row is created with contractEnd set and every
 * other field left at its natural default (null), matching exactly what a
 * fresh single-edit save would produce if only that one field were filled
 * in. No faculty member is silently skipped, avoiding a state where some
 * selected rows succeed and others don't with no clear reason why.
 *
 * Prisma has no native bulk-upsert operation, so this runs one upsert per
 * faculty member inside a single $transaction — the same batched-writes-in-
 * one-transaction pattern already established in clone_route.ts — rather
 * than a bare loop of unwrapped calls, so the whole renewal either fully
 * succeeds or fully rolls back.
 *
 * Every facultyId is verified to reference a real Faculty row before the
 * transaction runs, since FacultyWorkloadPolicy.facultyId is a required FK
 * — creating a policy for a nonexistent faculty member would otherwise
 * fail partway through the transaction with a raw constraint error instead
 * of a clear 404 up front.
 */

import { NextRequest, NextResponse } from 'next/server';
import { prisma }                    from '@/lib/prisma';
import { writeAuditLog }             from '@/lib/auditService';
import { facultyWorkloadPolicyBulkRenewSchema, formatZodErrors } from '@/lib/validation';

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const rawUserId = request.headers.get('x-user-id');
    const userId    = rawUserId ? parseInt(rawUserId, 10) : NaN;
    if (!rawUserId || isNaN(userId)) {
      return NextResponse.json(
        { success: false, message: 'Authentication required' },
        { status: 401 },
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

    const parsed = facultyWorkloadPolicyBulkRenewSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(parsed.error) },
        { status: 400 },
      );
    }

    const { facultyIds, contractEnd } = parsed.data;

    // Verify every facultyId is real before writing anything — a required
    // FK failure partway through the transaction would be a much less
    // useful error than catching this up front.
    const existingFaculty = await prisma.faculty.findMany({
      where:  { facultyId: { in: facultyIds } },
      select: { facultyId: true },
    });
    const existingFacultyIds = new Set(existingFaculty.map((f) => f.facultyId));
    const invalidFacultyIds  = facultyIds.filter((id) => !existingFacultyIds.has(id));

    if (invalidFacultyIds.length > 0) {
      return NextResponse.json(
        {
          success: false,
          message: `${invalidFacultyIds.length} selected faculty member(s) could not be found: ` +
                    `${invalidFacultyIds.join(', ')}.`,
        },
        { status: 404 },
      );
    }

    await prisma.$transaction(
      facultyIds.map((facultyId) =>
        prisma.facultyWorkloadPolicy.upsert({
          where:  { facultyId },
          update: { contractEnd },
          create: {
            facultyId,
            contractEnd,
            maxWeeklyHours:   null,
            maxCoursesPerSem: null,
            contractStart:    null,
            contractRef:      null,
            notes:            null,
          },
        }),
      ),
    );

    await writeAuditLog({
      entityType:  'faculty_workload_policy',
      entityId:    facultyIds[0], // best-effort primary entity reference; full list is in metadata
      action:      'manual_edit',
      performedBy: userId,
      metadata:    { bulkRenewal: true, facultyIds, contractEnd },
    });

    return NextResponse.json({
      success: true,
      data: {
        renewedCount:      facultyIds.length,
        renewedFacultyIds: facultyIds,
      },
    });
  } catch (error) {
    console.error('Bulk renew faculty workload policy error:', error);
    return NextResponse.json(
      { success: false, message: 'An unexpected error occurred while renewing contracts' },
      { status: 500 },
    );
  }
}