import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { buildingSchema, buildingUpdateSchema, formatZodErrors } from '@/lib/validation';

// GET /api/buildings
export async function GET(request: NextRequest) {
  try {
    const buildings = await prisma.building.findMany({
      orderBy: { name: 'asc' },
      include: {
        _count: { select: { rooms: true } },
      },
    });

    return NextResponse.json({
      success: true,
      data:    buildings,
      count:   buildings.length,
    });
  } catch (error) {
    console.error('Get buildings error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to fetch buildings' },
      { status: 500 }
    );
  }
}

// POST /api/buildings
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    const validation = buildingSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(validation.error) },
        { status: 400 }
      );
    }

    const data = validation.data;
    const code = data.code.trim().toUpperCase();

    const existing = await prisma.building.findUnique({ where: { code } });
    if (existing) {
      return NextResponse.json(
        { success: false, message: 'Building code already exists' },
        { status: 409 }
      );
    }

    try {
      const building = await prisma.building.create({
        data: {
          name: data.name.trim(),
          code,
        },
      });

      return NextResponse.json(
        { success: true, message: 'Building created successfully', data: building },
        { status: 201 }
      );
    } catch (e: any) {
      // P2002 fallback for race conditions between the pre-check and create
      if (e?.code === 'P2002') {
        return NextResponse.json(
          { success: false, message: 'Building code already exists' },
          { status: 409 }
        );
      }
      throw e;
    }
  } catch (error) {
    console.error('Create building error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to create building' },
      { status: 500 }
    );
  }
}

// PUT /api/buildings?id=
export async function PUT(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id || isNaN(parseInt(id, 10)) || parseInt(id, 10) <= 0) {
      return NextResponse.json(
        { success: false, message: 'Valid Building ID required' },
        { status: 400 }
      );
    }

    const buildingId = parseInt(id, 10);

    const existing = await prisma.building.findUnique({ where: { buildingId } });
    if (!existing) {
      return NextResponse.json(
        { success: false, message: 'Building not found' },
        { status: 404 }
      );
    }

    const body = await request.json();
    const validation = buildingUpdateSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(validation.error) },
        { status: 400 }
      );
    }

    const data = validation.data;
    const normalizedCode = data.code !== undefined ? data.code.trim().toUpperCase() : undefined;

    if (normalizedCode !== undefined && normalizedCode !== existing.code) {
      const duplicate = await prisma.building.findFirst({
        where: { code: normalizedCode, NOT: { buildingId } },
      });
      if (duplicate) {
        return NextResponse.json(
          { success: false, message: 'Another building with this code already exists' },
          { status: 409 }
        );
      }
    }

    try {
      const building = await prisma.building.update({
        where: { buildingId },
        data: {
          ...(data.name !== undefined && { name: data.name.trim() }),
          ...(normalizedCode !== undefined && { code: normalizedCode }),
        },
      });

      return NextResponse.json({
        success: true,
        message: 'Building updated successfully',
        data:    building,
      });
    } catch (e: any) {
      if (e?.code === 'P2002') {
        return NextResponse.json(
          { success: false, message: 'Another building with this code already exists' },
          { status: 409 }
        );
      }
      throw e;
    }
  } catch (error) {
    console.error('Update building error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to update building' },
      { status: 500 }
    );
  }
}

// DELETE /api/buildings?id= — hard delete with dependency guard
export async function DELETE(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id || isNaN(parseInt(id, 10)) || parseInt(id, 10) <= 0) {
      return NextResponse.json(
        { success: false, message: 'Valid Building ID required' },
        { status: 400 }
      );
    }

    const buildingId = parseInt(id, 10);

    const existing = await prisma.building.findUnique({
      where: { buildingId },
      include: { _count: { select: { rooms: true } } },
    });

    if (!existing) {
      return NextResponse.json(
        { success: false, message: 'Building not found' },
        { status: 404 }
      );
    }

    if (existing._count.rooms > 0) {
      return NextResponse.json(
        {
          success: false,
          message: `Cannot delete building: it still has ${existing._count.rooms} room(s) assigned to it.`,
        },
        { status: 409 }
      );
    }

    try {
      await prisma.building.delete({ where: { buildingId } });
    } catch (e: any) {
      // P2003: foreign key constraint violation. Covers the rare race
      // where a Room is created for this building between the _count
      // check above and this delete call — the DB-level FK rejects the
      // delete even though our application-level guard saw zero rooms.
      if (e?.code === 'P2003') {
        return NextResponse.json(
          {
            success: false,
            message: 'Cannot delete building: a room was just assigned to it. Please refresh and try again.',
          },
          { status: 409 }
        );
      }
      throw e;
    }

    return NextResponse.json({
      success: true,
      message: 'Building deleted successfully',
    });
  } catch (error) {
    console.error('Delete building error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to delete building' },
      { status: 500 }
    );
  }
}