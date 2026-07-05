import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { roomSchema, roomUpdateSchema, formatZodErrors } from '@/lib/validation';

// Equipment item shape accepted in the request body alongside room fields.
// Validated manually here rather than via roomEquipmentSchema, since that
// schema expects a roomId that doesn't exist yet on create.
interface EquipmentInput {
  equipmentName: string;
  quantity: number;
}

function validateEquipmentList(raw: unknown): { valid: EquipmentInput[] | null; error: string | null } {
  if (raw === undefined) return { valid: [], error: null };
  if (!Array.isArray(raw)) return { valid: null, error: 'equipment must be an array' };

  const cleaned: EquipmentInput[] = [];
  for (const item of raw) {
    if (
      typeof item !== 'object' || item === null ||
      typeof (item as any).equipmentName !== 'string' ||
      (item as any).equipmentName.trim().length === 0 ||
      (item as any).equipmentName.trim().length > 100 ||
      typeof (item as any).quantity !== 'number' ||
      !Number.isInteger((item as any).quantity) ||
      (item as any).quantity < 1
    ) {
      return { valid: null, error: 'Each equipment item requires a non-empty equipmentName (max 100 chars) and a positive integer quantity' };
    }
    cleaned.push({
      equipmentName: (item as any).equipmentName.trim(),
      quantity: (item as any).quantity,
    });
  }

  // Reject duplicate equipment names within the same submission — the DB's
  // @@unique([roomId, equipmentName]) would catch this too, but a clean
  // 400 here is more useful than a generic Prisma error.
  const names = cleaned.map((e) => e.equipmentName.toLowerCase());
  if (new Set(names).size !== names.length) {
    return { valid: null, error: 'Duplicate equipment names are not allowed for the same room' };
  }

  return { valid: cleaned, error: null };
}

// GET /api/rooms
// Optional: ?buildingId=1  ?roomType=lab  ?isActive=true
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const buildingIdParam = searchParams.get('buildingId');
    const roomTypeParam   = searchParams.get('roomType');
    const isActive        = searchParams.get('isActive');

    const VALID_ROOM_TYPES = ['lecture_hall', 'lab', 'seminar_room', 'auditorium'] as const;
    type ValidRoomType = typeof VALID_ROOM_TYPES[number];

    if (roomTypeParam !== null && !VALID_ROOM_TYPES.includes(roomTypeParam as ValidRoomType)) {
      return NextResponse.json(
        { success: false, message: `Invalid roomType. Must be one of: ${VALID_ROOM_TYPES.join(', ')}` },
        { status: 400 }
      );
    }

    let validBuildingId: number | null = null;
    if (buildingIdParam !== null) {
      const parsed = parseInt(buildingIdParam, 10);
      if (isNaN(parsed) || parsed <= 0) {
        return NextResponse.json(
          { success: false, message: 'buildingId must be a positive integer' },
          { status: 400 }
        );
      }
      validBuildingId = parsed;
    }

    const where: Record<string, unknown> = {};
    if (validBuildingId !== null) where.buildingId = validBuildingId;
    if (roomTypeParam !== null)   where.roomType   = roomTypeParam;
    if (isActive !== null)        where.isActive   = isActive === 'true';

    const rooms = await prisma.room.findMany({
      where,
      orderBy: [{ buildingId: 'asc' }, { roomNumber: 'asc' }],
      include: {
        building:  { select: { buildingId: true, name: true, code: true } },
        equipment: { orderBy: { equipmentName: 'asc' } },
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
      data:    rooms,
      count:   rooms.length,
    });
  } catch (error) {
    console.error('Get rooms error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to fetch rooms' },
      { status: 500 }
    );
  }
}

// POST /api/rooms
// Creates a Room with an optional nested equipment list in a single
// Prisma nested write (not a manual transaction — this is the idiomatic
// Prisma pattern for "create parent with children in one call").
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    const validation = roomSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(validation.error) },
        { status: 400 }
      );
    }

    const data = validation.data;

    const { valid: equipment, error: equipmentError } = validateEquipmentList((body as any).equipment);
    if (equipmentError) {
      return NextResponse.json(
        { success: false, message: equipmentError },
        { status: 400 }
      );
    }

    // Verify building exists
    const building = await prisma.building.findUnique({
      where: { buildingId: data.buildingId },
    });
    if (!building) {
      return NextResponse.json(
        { success: false, message: 'Building not found' },
        { status: 404 }
      );
    }

    // Composite uniqueness: roomNumber must be unique WITHIN this building,
    // not globally — the same number can exist in a different building.
    const existing = await prisma.room.findFirst({
      where: { buildingId: data.buildingId, roomNumber: data.roomNumber },
    });
    if (existing) {
      return NextResponse.json(
        { success: false, message: 'A room with this number already exists in the selected building' },
        { status: 409 }
      );
    }

    try {
      const room = await prisma.room.create({
        data: {
          roomNumber: data.roomNumber,
          buildingId: data.buildingId,
          roomType:   data.roomType,
          capacity:   data.capacity,
          ...(equipment && equipment.length > 0 && {
            equipment: { create: equipment },
          }),
        },
        include: {
          building:  { select: { buildingId: true, name: true, code: true } },
          equipment: { orderBy: { equipmentName: 'asc' } },
        },
      });

      return NextResponse.json(
        { success: true, message: 'Room created successfully', data: room },
        { status: 201 }
      );
    } catch (e: any) {
      if (e?.code === 'P2002') {
        return NextResponse.json(
          { success: false, message: 'A room with this number already exists in the selected building' },
          { status: 409 }
        );
      }
      throw e;
    }
  } catch (error) {
    console.error('Create room error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to create room' },
      { status: 500 }
    );
  }
}

// PUT /api/rooms?id=
// Updates room fields and, if an equipment array is provided, fully
// reconciles the equipment set (delete-then-recreate inside a
// transaction) since PUT receives the complete desired equipment list,
// not an incremental diff.
export async function PUT(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id || isNaN(parseInt(id, 10)) || parseInt(id, 10) <= 0) {
      return NextResponse.json(
        { success: false, message: 'Valid Room ID required' },
        { status: 400 }
      );
    }

    const roomId = parseInt(id, 10);

    const existing = await prisma.room.findUnique({ where: { roomId } });
    if (!existing) {
      return NextResponse.json(
        { success: false, message: 'Room not found' },
        { status: 404 }
      );
    }

    const body = await request.json();
    const validation = roomUpdateSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(validation.error) },
        { status: 400 }
      );
    }

    const data = validation.data;

    const equipmentProvided = (body as any).equipment !== undefined;
    const { valid: equipment, error: equipmentError } = validateEquipmentList((body as any).equipment);
    if (equipmentError) {
      return NextResponse.json(
        { success: false, message: equipmentError },
        { status: 400 }
      );
    }

    // Verify new building exists if buildingId is changing
    const targetBuildingId = data.buildingId ?? existing.buildingId;
    if (data.buildingId !== undefined && data.buildingId !== existing.buildingId) {
      const building = await prisma.building.findUnique({ where: { buildingId: data.buildingId } });
      if (!building) {
        return NextResponse.json(
          { success: false, message: 'Building not found' },
          { status: 404 }
        );
      }
    }

    // Composite uniqueness check if buildingId or roomNumber is changing
    const targetRoomNumber = data.roomNumber ?? existing.roomNumber;
    if (data.buildingId !== undefined || data.roomNumber !== undefined) {
      const duplicate = await prisma.room.findFirst({
        where: {
          buildingId: targetBuildingId,
          roomNumber: targetRoomNumber,
          NOT: { roomId },
        },
      });
      if (duplicate) {
        return NextResponse.json(
          { success: false, message: 'Another room with this number already exists in the selected building' },
          { status: 409 }
        );
      }
    }

    try {
      const room = await prisma.$transaction(async (tx) => {
        const updated = await tx.room.update({
          where: { roomId },
          data: {
            ...(data.roomNumber !== undefined && { roomNumber: data.roomNumber }),
            ...(data.buildingId !== undefined && { buildingId: data.buildingId }),
            ...(data.roomType   !== undefined && { roomType:   data.roomType }),
            ...(data.capacity   !== undefined && { capacity:   data.capacity }),
            ...(data.isActive   !== undefined && { isActive:   data.isActive }),
          },
        });

        // Full reconciliation: PUT carries the complete desired equipment
        // list, so replace the existing set rather than diffing it.
        if (equipmentProvided) {
          await tx.roomEquipment.deleteMany({ where: { roomId } });
          if (equipment && equipment.length > 0) {
            await tx.roomEquipment.createMany({
              data: equipment.map((e) => ({ roomId, equipmentName: e.equipmentName, quantity: e.quantity })),
            });
          }
        }

        return updated;
      });

      const result = await prisma.room.findUnique({
        where: { roomId: room.roomId },
        include: {
          building:  { select: { buildingId: true, name: true, code: true } },
          equipment: { orderBy: { equipmentName: 'asc' } },
        },
      });

      return NextResponse.json({
        success: true,
        message: 'Room updated successfully',
        data:    result,
      });
    } catch (e: any) {
      if (e?.code === 'P2002') {
        return NextResponse.json(
          { success: false, message: 'Another room with this number already exists in the selected building' },
          { status: 409 }
        );
      }
      throw e;
    }
  } catch (error) {
    console.error('Update room error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to update room' },
      { status: 500 }
    );
  }
}

// DELETE /api/rooms?id= — hard delete with dependency guard
export async function DELETE(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id || isNaN(parseInt(id, 10)) || parseInt(id, 10) <= 0) {
      return NextResponse.json(
        { success: false, message: 'Valid Room ID required' },
        { status: 400 }
      );
    }

    const roomId = parseInt(id, 10);

    const existing = await prisma.room.findUnique({
      where: { roomId },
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
        { success: false, message: 'Room not found' },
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
          message: `Cannot delete room: it is still linked to ${blockers.join(', ')}.`,
        },
        { status: 409 }
      );
    }

    try {
      await prisma.$transaction(async (tx) => {
        // Equipment is owned data — cascade it before the room delete.
        await tx.roomEquipment.deleteMany({ where: { roomId } });
        await tx.room.delete({ where: { roomId } });
      });
    } catch (e: any) {
      // P2003: a timetable/section assignment FK appeared in the race
      // window between the _count check above and this delete.
      if (e?.code === 'P2003') {
        return NextResponse.json(
          {
            success: false,
            message: 'Cannot delete room: it was just assigned in a schedule. Please refresh and try again.',
          },
          { status: 409 }
        );
      }
      throw e;
    }

    return NextResponse.json({
      success: true,
      message: 'Room deleted successfully',
    });
  } catch (error) {
    console.error('Delete room error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to delete room' },
      { status: 500 }
    );
  }
}