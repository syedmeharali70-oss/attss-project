import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

function isAuthenticated(request: NextRequest): boolean {
  const userRole = request.headers.get('x-user-role');
  return userRole === 'ADMIN' || userRole === 'FACULTY' || userRole === 'STUDENT';
}

function isAdmin(request: NextRequest): boolean {
  return request.headers.get('x-user-role') === 'ADMIN';
}

export async function GET(request: NextRequest) {
  try {
    if (!isAuthenticated(request)) {
      return NextResponse.json({ success: false, message: 'Authentication required' }, { status: 401 });
    }

    const buildings = await prisma.building.findMany({
      orderBy: { buildingName: 'asc' },
      include: {
        _count: {
          select: { rooms: true }
        }
      }
    });

    return NextResponse.json({ success: true, data: buildings });
  } catch (error) {
    console.error('Get buildings error:', error);
    return NextResponse.json({ success: false, message: 'Failed to fetch buildings layer' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    if (!isAdmin(request)) {
      return NextResponse.json({ success: false, message: 'Admin access required' }, { status: 403 });
    }

    const body = await request.json();
    const { buildingName, buildingCode, location } = body;

    if (!buildingName || !buildingCode) {
      return NextResponse.json({ success: false, message: 'Required fields missing' }, { status: 400 });
    }

    const existing = await prisma.building.findFirst({
      where: { buildingCode: buildingCode.trim().toUpperCase() }
    });

    if (existing) {
      return NextResponse.json({ success: false, message: 'Building code must be globally unique' }, { status: 409 });
    }

    const building = await prisma.building.create({
      data: {
        buildingName: buildingName.trim(),
        buildingCode: buildingCode.trim().toUpperCase(),
        location: location?.trim() || null,
        isActive: true
      }
    });

    return NextResponse.json({ success: true, message: 'Building created successfully', data: building }, { status: 201 });
  } catch (error) {
    console.error('Create building error:', error);
    return NextResponse.json({ success: false, message: 'Internal pipeline insertion error' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    if (!isAdmin(request)) {
      return NextResponse.json({ success: false, message: 'Admin access required' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const id = Number(searchParams.get('id'));

    if (!id || isNaN(id)) {
      return NextResponse.json({ success: false, message: 'Valid building index parameter required' }, { status: 400 });
    }

    const body = await request.json();
    const { buildingName, buildingCode, location, isActive } = body;

    const building = await prisma.building.update({
      where: { id },
      data: {
        ...(buildingName !== undefined && { buildingName: buildingName.trim() }),
        ...(buildingCode !== undefined && { buildingCode: buildingCode.trim().toUpperCase() }),
        ...(location !== undefined && { location: location?.trim() || null }),
        ...(isActive !== undefined && { isActive })
      }
    });

    return NextResponse.json({ success: true, message: 'Building operational states synchronized', data: building });
  } catch (error) {
    console.error('Update building error:', error);
    return NextResponse.json({ success: false, message: 'Mutation processing failed' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    if (!isAdmin(request)) {
      return NextResponse.json({ success: false, message: 'Admin access required' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const id = Number(searchParams.get('id'));

    if (!id || isNaN(id)) {
      return NextResponse.json({ success: false, message: 'Valid reference context parameter required' }, { status: 400 });
    }

    // Checking cascade safeguard blocks rules manually before complete drops
    const linkedActiveTimetables = await prisma.timetable.findFirst({
      where: { room: { buildingId: id }, isActive: true }
    });

    if (linkedActiveTimetables) {
      return NextResponse.json({
        success: false,
        message: 'Cannot wipe infrastructural buildings containing active scheduled layouts'
      }, { status: 409 });
    }

    await prisma.building.delete({ where: { id } });

    return NextResponse.json({ success: true, message: 'Building and cascades wiped cleanly' });
  } catch (error) {
    console.error('Delete building error:', error);
    return NextResponse.json({ success: false, message: 'Database deletion constraints failure' }, { status: 500 });
  }
}