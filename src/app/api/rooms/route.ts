import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  roomSchema,
  roomUpdateSchema,
  formatZodErrors
} from '@/lib/validation';

// Helper: Check if user is authenticated (Any valid role exists)
function isAuthenticated(request: NextRequest): boolean {
  const userRole = request.headers.get('x-user-role');
  return userRole === 'ADMIN' || userRole === 'FACULTY' || userRole === 'STUDENT';
}

// Helper: Admin auth checking via Proxy Headers
function isAdmin(request: NextRequest): boolean {
  const userRole = request.headers.get('x-user-role');
  return userRole === 'ADMIN';
}

// Helper: Validate numeric ID
function validateId(id: string | null) {
  if (!id) return null;
  const parsed = Number(id);
  if (isNaN(parsed) || parsed <= 0) return null;
  return parsed;
}

//
// GET /api/rooms - List rooms (🛡️ Secured)
//
export async function GET(request: NextRequest) {
  try {
    // Auth Check: System internal hai toh bina login access nahi milega
    if (!isAuthenticated(request)) {
      return NextResponse.json(
        { success: false, message: 'Authentication required' },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);
    const isAvailable = searchParams.get('isAvailable');
    const type = searchParams.get('type');
    const buildingId = searchParams.get('buildingId');

    const where: any = {};

    if (isAvailable !== null) {
      where.isAvailable = isAvailable === 'true';
    }

    if (type) {
      // Safe type mapping for filtering
      let filterType = type;
      if (type === 'LECTURE_ROOM') filterType = 'LECTURE';
      where.type = filterType as any;
    }

    if (buildingId) {
      const buildingIdNum = Number(buildingId);
      if (isNaN(buildingIdNum)) {
        return NextResponse.json(
          { success: false, message: 'Invalid building ID' },
          { status: 400 }
        );
      }
      where.buildingId = buildingIdNum;
    }

    const rooms = await prisma.room.findMany({
      where,
      orderBy: { roomName: 'asc' },
      include: {
        building: {
          select: {
            id: true,
            buildingName: true
          }
        },
        timetables: {
          where: { isActive: true },
          select: {
            id: true,
            dayOfWeek: true,
            startTime: true,
            endTime: true
          }
        }
      }
    });

    return NextResponse.json({
      success: true,
      data: rooms,
      count: rooms.length
    });
  } catch (error) {
    console.error('Get rooms error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to fetch rooms' },
      { status: 500 }
    );
  }
}

//
// POST /api/rooms - Create room
//
export async function POST(request: NextRequest) {
  try {
    if (!isAdmin(request)) {
      return NextResponse.json(
        { success: false, message: 'Admin access required' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const validation = roomSchema.safeParse(body);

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

    const building = await prisma.building.findUnique({
      where: { id: data.buildingId }
    });

    if (!building) {
      return NextResponse.json(
        { success: false, message: 'Building not found' },
        { status: 404 }
      );
    }

    const existing = await prisma.room.findFirst({
      where: {
        buildingId: data.buildingId,
        roomNumber: data.roomNumber
      }
    });

    if (existing) {
      return NextResponse.json(
        {
          success: false,
          message: 'Room number already exists in this building'
        },
        { status: 409 }
      );
    }

    // 🎯 FIX: Map LECTURE_ROOM to LECTURE for schema.prisma
    let dbRoomType: 'LECTURE' | 'LAB' = 'LECTURE';
    if (data.type === 'LAB') {
      dbRoomType = 'LAB';
    } else if (data.type === 'LECTURE_ROOM' || (data.type as string) === 'LECTURE') {
      dbRoomType = 'LECTURE';
    }

    const room = await prisma.room.create({
      data: {
        buildingId: data.buildingId,
        roomName: data.roomName,
        roomNumber: data.roomNumber,
        capacity: data.capacity,
        type: dbRoomType, // 👈 Handled dynamically
        floorNumber: data.floorNumber ?? 1,
        equipment: data.equipment
      }
    });

    return NextResponse.json(
      {
        success: true,
        message: 'Room created successfully',
        data: room
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('Create room error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to create room' },
      { status: 500 }
    );
  }
}

//
// PUT /api/rooms - Update room
//
export async function PUT(request: NextRequest) {
  try {
    if (!isAdmin(request)) {
      return NextResponse.json(
        { success: false, message: 'Admin access required' },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const roomId = validateId(searchParams.get('id'));

    if (!roomId) {
      return NextResponse.json(
        { success: false, message: 'Valid room ID required' },
        { status: 400 }
      );
    }

    const existingRoom = await prisma.room.findUnique({
      where: { id: roomId }
    });

    if (!existingRoom) {
      return NextResponse.json(
        { success: false, message: 'Room not found' },
        { status: 404 }
      );
    }

    const body = await request.json();
    const validation = roomUpdateSchema.safeParse(body);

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

    // Target building check karein agar buildingId pass ho rahi ho
    const targetBuildingId = data.buildingId ?? existingRoom.buildingId;
    const targetRoomNumber = data.roomNumber ?? existingRoom.roomNumber;

    if (data.buildingId !== undefined) {
      const buildingExists = await prisma.building.findUnique({
        where: { id: data.buildingId }
      });
      if (!buildingExists) {
        return NextResponse.json(
          { success: false, message: 'Target building not found' },
          { status: 404 }
        );
      }
    }

    // Dynamic duplicate check (Current block ya shifted block dono ke liye safe)
    if (data.roomNumber !== undefined || data.buildingId !== undefined) {
      const duplicate = await prisma.room.findFirst({
        where: {
          buildingId: targetBuildingId,
          roomNumber: targetRoomNumber,
          NOT: { id: roomId }
        }
      });

      if (duplicate) {
        return NextResponse.json(
          {
            success: false,
            message: 'Room number already exists in the target building'
          },
          { status: 409 }
        );
      }
    }

    // 🎯 FIX: Map type update safely if provided
    let dbUpdateType: 'LECTURE' | 'LAB' | undefined = undefined;
    if (data.type !== undefined) {
      if (data.type === 'LAB') {
        dbUpdateType = 'LAB';
      } else {
        dbUpdateType = 'LECTURE';
      }
    }

    const room = await prisma.room.update({
      where: { id: roomId },
      data: {
        ...(data.buildingId !== undefined && { buildingId: data.buildingId }),
        ...(data.roomName !== undefined && { roomName: data.roomName }),
        ...(data.roomNumber !== undefined && { roomNumber: data.roomNumber }),
        ...(data.capacity !== undefined && { capacity: data.capacity }),
        ...(dbUpdateType !== undefined && { type: dbUpdateType }), // 👈 Clean Enum Mapping used here
        ...(data.floorNumber !== undefined && { floorNumber: data.floorNumber }),
        ...(data.equipment !== undefined && { equipment: data.equipment }),
        ...(data.isAvailable !== undefined && { isAvailable: data.isAvailable })
      }
    });

    return NextResponse.json({
      success: true,
      message: 'Room updated successfully',
      data: room
    });
  } catch (error) {
    console.error('Update room error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to update room' },
      { status: 500 }
    );
  }
}

//
// DELETE /api/rooms - Soft delete
//
export async function DELETE(request: NextRequest) {
  try {
    if (!isAdmin(request)) {
      return NextResponse.json(
        { success: false, message: 'Admin access required' },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const roomId = validateId(searchParams.get('id'));

    if (!roomId) {
      return NextResponse.json(
        { success: false, message: 'Valid room ID required' },
        { status: 400 }
      );
    }

    const existingRoom = await prisma.room.findUnique({
      where: { id: roomId }
    });

    if (!existingRoom) {
      return NextResponse.json(
        { success: false, message: 'Room not found' },
        { status: 404 }
      );
    }

    const activeTimetable = await prisma.timetable.findFirst({
      where: {
        roomId: roomId,
        isActive: true
      }
    });

    if (activeTimetable) {
      return NextResponse.json(
        {
          success: false,
          message: 'Cannot deactivate room with active timetable assignments'
        },
        { status: 409 }
      );
    }

    const room = await prisma.room.update({
      where: { id: roomId },
      data: { isAvailable: false }
    });

    return NextResponse.json({
      success: true,
      message: 'Room deactivated successfully',
      data: room
    });
  } catch (error) {
    console.error('Delete room error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to deactivate room' },
      { status: 500 }
    );
  }
}