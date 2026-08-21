import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  facultyAvailabilitySchema,
  facultyAvailabilityUpdateSchema,
  formatZodErrors,
} from '@/lib/validation';
import { getOwnFacultyId } from '@/lib/get-user';

// ─── Resource-level authorization ───────────────────────────────────────────
// middleware.ts only confirms the caller is ADMIN or FACULTY (route-level).
// It has no notion of *whose* availability is being read or written, so
// without the check below any authenticated FACULTY user could pass an
// arbitrary facultyId and read or overwrite another faculty member's
// availability data (IDOR). ADMIN is unrestricted; FACULTY is confined to
// their own facultyId, resolved server-side from the session (x-user-id),
// never trusted from client input.
//
// Returns null when the caller may proceed unrestricted (ADMIN).
// Returns a NextResponse to short-circuit the handler when the caller is
// FACULTY and either has no linked Faculty record, or is targeting a
// facultyId other than their own.
async function enforceOwnFacultyIdOrAdmin(
  request: NextRequest,
  targetFacultyId: number | null,
): Promise<NextResponse | null> {
  const role = request.headers.get('x-user-role');
  if (role === 'ADMIN') return null;

  const ownFacultyId = await getOwnFacultyId(request);
  if (ownFacultyId === null) {
    return NextResponse.json(
      { success: false, message: 'No faculty record linked to this account' },
      { status: 403 }
    );
  }

  if (targetFacultyId !== null && targetFacultyId !== ownFacultyId) {
    return NextResponse.json(
      { success: false, message: 'You may only access your own availability records' },
      { status: 403 }
    );
  }

  return null;
}

// ─── Time serialization ──────────────────────────────────────────────────────
// @db.Time(0) fields are returned by Prisma as Date objects at runtime,
// even though the generated TypeScript types declare them as DateTime (string).
// Serialize to HH:MM strings for consistent API responses.
// Mirrors fromTimeDate() in the time-slots route exactly.

function fromTimeDate(d: Date): string {
  const h = String(d.getUTCHours()).padStart(2, '0');
  const m = String(d.getUTCMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

function serializeTimeSlot(
  slot: Record<string, unknown> | null | undefined
): Record<string, unknown> | null | undefined {
  if (!slot) return slot;
  return {
    ...slot,
    startTime: slot.startTime instanceof Date ? fromTimeDate(slot.startTime) : slot.startTime,
    endTime:   slot.endTime   instanceof Date ? fromTimeDate(slot.endTime)   : slot.endTime,
  };
}

// ─── Handlers ────────────────────────────────────────────────────────────────

const VALID_AVAILABILITY_TYPES = ['preferred', 'available', 'unavailable'] as const;
type ValidAvailabilityType = typeof VALID_AVAILABILITY_TYPES[number];

// GET /api/faculty-availability
// Supports: ?facultyId=1  ?slotId=1  ?availabilityType=preferred
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const facultyIdParam        = searchParams.get('facultyId');
    const slotIdParam           = searchParams.get('slotId');
    const availabilityTypeParam = searchParams.get('availabilityType');

    if (facultyIdParam !== null) {
      const parsed = parseInt(facultyIdParam, 10);
      if (isNaN(parsed) || parsed <= 0) {
        return NextResponse.json(
          { success: false, message: 'facultyId must be a positive integer' },
          { status: 400 }
        );
      }
    }

    if (slotIdParam !== null) {
      const parsed = parseInt(slotIdParam, 10);
      if (isNaN(parsed) || parsed <= 0) {
        return NextResponse.json(
          { success: false, message: 'slotId must be a positive integer' },
          { status: 400 }
        );
      }
    }

    if (
      availabilityTypeParam !== null &&
      !VALID_AVAILABILITY_TYPES.includes(availabilityTypeParam as ValidAvailabilityType)
    ) {
      return NextResponse.json(
        {
          success: false,
          message: `Invalid availabilityType. Must be one of: ${VALID_AVAILABILITY_TYPES.join(', ')}`,
        },
        { status: 400 }
      );
    }

    const requestedFacultyId = facultyIdParam !== null ? parseInt(facultyIdParam, 10) : null;

    // FACULTY callers are confined to their own facultyId. If they passed a
    // different one, 403. If they passed none at all, force the filter to
    // their own facultyId rather than letting the query fall through to
    // "no filter" (which would return every faculty member's availability).
    const role = request.headers.get('x-user-role');
    let effectiveFacultyId = requestedFacultyId;
    if (role !== 'ADMIN') {
      const authError = await enforceOwnFacultyIdOrAdmin(request, requestedFacultyId);
      if (authError) return authError;
      if (effectiveFacultyId === null) {
        effectiveFacultyId = await getOwnFacultyId(request);
      }
    }

    const where: Record<string, unknown> = {};
    if (effectiveFacultyId !== null)    where.facultyId        = effectiveFacultyId;
    if (slotIdParam !== null)           where.slotId           = parseInt(slotIdParam, 10);
    if (availabilityTypeParam !== null) where.availabilityType = availabilityTypeParam;

    const records = await prisma.facultyAvailability.findMany({
      where,
      orderBy: [{ facultyId: 'asc' }, { slotId: 'asc' }],
      include: {
        faculty: {
          select: {
            facultyId:    true,
            employeeCode: true,
            fullName:     true,
            isActive:     true,
            facultyDepartments: {
              where:   { isPrimary: true },
              include: { department: { select: { name: true, code: true } } },
              take:    1,
            },
          },
        },
        timeSlot: {
          select: {
            slotId:       true,
            dayOfWeek:    true,
            startTime:    true,
            endTime:      true,
            slotLabel:    true,
            durationMins: true,
            isActive:     true,
          },
        },
      },
    });

    // Serialize @db.Time(0) Date objects to HH:MM strings
    const data = records.map((r) => ({
      ...r,
      timeSlot: serializeTimeSlot(r.timeSlot as Record<string, unknown>),
    }));

    return NextResponse.json({ success: true, data, count: data.length });
  } catch (error) {
    console.error('Get faculty availability error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to fetch faculty availability' },
      { status: 500 }
    );
  }
}

// POST /api/faculty-availability
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    const validation = facultyAvailabilitySchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(validation.error) },
        { status: 400 }
      );
    }

    const data = validation.data;

    const authError = await enforceOwnFacultyIdOrAdmin(request, data.facultyId);
    if (authError) return authError;

    // Verify faculty exists and is active
    const faculty = await prisma.faculty.findUnique({
      where: { facultyId: data.facultyId },
    });
    if (!faculty) {
      return NextResponse.json(
        { success: false, message: 'Faculty member not found' },
        { status: 404 }
      );
    }
    if (!faculty.isActive) {
      return NextResponse.json(
        { success: false, message: 'Cannot set availability for an inactive faculty member' },
        { status: 409 }
      );
    }

    // Verify time slot exists and is active
    const slot = await prisma.timeSlot.findUnique({
      where: { slotId: data.slotId },
    });
    if (!slot) {
      return NextResponse.json(
        { success: false, message: 'Time slot not found' },
        { status: 404 }
      );
    }
    if (!slot.isActive) {
      return NextResponse.json(
        { success: false, message: 'Cannot set availability for an inactive time slot' },
        { status: 409 }
      );
    }

    try {
      const record = await prisma.facultyAvailability.create({
        data: {
          facultyId:        data.facultyId,
          slotId:           data.slotId,
          availabilityType: data.availabilityType,
        },
        include: {
          faculty: {
            select: { facultyId: true, employeeCode: true, fullName: true },
          },
          timeSlot: {
            select: {
              slotId: true, dayOfWeek: true, slotLabel: true,
              startTime: true, endTime: true,
            },
          },
        },
      });

      return NextResponse.json(
        {
          success: true,
          message: 'Faculty availability created successfully',
          data: {
            ...record,
            timeSlot: serializeTimeSlot(record.timeSlot as Record<string, unknown>),
          },
        },
        { status: 201 }
      );
    } catch (e: any) {
      if (e?.code === 'P2002') {
        return NextResponse.json(
          {
            success: false,
            message: 'An availability record already exists for this faculty member and time slot',
          },
          { status: 409 }
        );
      }
      throw e;
    }
  } catch (error) {
    console.error('Create faculty availability error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to create faculty availability' },
      { status: 500 }
    );
  }
}

// PUT /api/faculty-availability?facultyId=X&slotId=Y
// Only availabilityType can be updated — composite PK is immutable.
export async function PUT(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const facultyIdParam = searchParams.get('facultyId');
    const slotIdParam    = searchParams.get('slotId');

    const facultyId = facultyIdParam !== null ? parseInt(facultyIdParam, 10) : NaN;
    const slotId    = slotIdParam    !== null ? parseInt(slotIdParam, 10)    : NaN;

    if (isNaN(facultyId) || facultyId <= 0 || isNaN(slotId) || slotId <= 0) {
      return NextResponse.json(
        { success: false, message: 'Valid facultyId and slotId are required' },
        { status: 400 }
      );
    }

    const authError = await enforceOwnFacultyIdOrAdmin(request, facultyId);
    if (authError) return authError;

    const existing = await prisma.facultyAvailability.findUnique({
      where: { facultyId_slotId: { facultyId, slotId } },
    });
    if (!existing) {
      return NextResponse.json(
        { success: false, message: 'Faculty availability record not found' },
        { status: 404 }
      );
    }

    const body = await request.json();
    const validation = facultyAvailabilityUpdateSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(validation.error) },
        { status: 400 }
      );
    }

    const data = validation.data;

    const record = await prisma.facultyAvailability.update({
      where: { facultyId_slotId: { facultyId, slotId } },
      data:  { availabilityType: data.availabilityType },
      include: {
        faculty: {
          select: { facultyId: true, employeeCode: true, fullName: true },
        },
        timeSlot: {
          select: {
            slotId: true, dayOfWeek: true, slotLabel: true,
            startTime: true, endTime: true,
          },
        },
      },
    });

    return NextResponse.json({
      success: true,
      message: 'Faculty availability updated successfully',
      data: {
        ...record,
        timeSlot: serializeTimeSlot(record.timeSlot as Record<string, unknown>),
      },
    });
  } catch (error) {
    console.error('Update faculty availability error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to update faculty availability' },
      { status: 500 }
    );
  }
}

// DELETE /api/faculty-availability?facultyId=X&slotId=Y
// No downstream FK children — always safe once record confirmed to exist.
export async function DELETE(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const facultyIdParam = searchParams.get('facultyId');
    const slotIdParam    = searchParams.get('slotId');

    const facultyId = facultyIdParam !== null ? parseInt(facultyIdParam, 10) : NaN;
    const slotId    = slotIdParam    !== null ? parseInt(slotIdParam, 10)    : NaN;

    if (isNaN(facultyId) || facultyId <= 0 || isNaN(slotId) || slotId <= 0) {
      return NextResponse.json(
        { success: false, message: 'Valid facultyId and slotId are required' },
        { status: 400 }
      );
    }

    const authError = await enforceOwnFacultyIdOrAdmin(request, facultyId);
    if (authError) return authError;

    const existing = await prisma.facultyAvailability.findUnique({
      where: { facultyId_slotId: { facultyId, slotId } },
    });
    if (!existing) {
      return NextResponse.json(
        { success: false, message: 'Faculty availability record not found' },
        { status: 404 }
      );
    }

    await prisma.facultyAvailability.delete({
      where: { facultyId_slotId: { facultyId, slotId } },
    });

    return NextResponse.json({
      success: true,
      message: 'Faculty availability record deleted successfully',
    });
  } catch (error) {
    console.error('Delete faculty availability error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to delete faculty availability record' },
      { status: 500 }
    );
  }
}