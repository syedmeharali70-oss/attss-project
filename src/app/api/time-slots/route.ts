import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { timeSlotSchema, timeSlotBase, timeSlotUpdateSchema, formatZodErrors } from '@/lib/validation';

// ─── Time utility functions ──────────────────────────────────────────────────

/** Convert "HH:MM" string to total minutes since midnight. */
function toMins(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/** Compute duration in minutes between two HH:MM strings. */
function durationMins(startTime: string, endTime: string): number {
  return toMins(endTime) - toMins(startTime);
}

/**
 * Convert "HH:MM" to a Date on the Unix epoch date (1970-01-01).
 * Prisma writes @db.Time(0) from the time component of a JS Date.
 * Using UTC prevents timezone shifts from altering the stored hour.
 */
function toTimeDate(hhmm: string): Date {
  const [h, m] = hhmm.split(':').map(Number);
  const d = new Date(0);              // 1970-01-01T00:00:00.000Z
  d.setUTCHours(h, m, 0, 0);
  return d;
}

/**
 * Extract "HH:MM" from a Prisma @db.Time DateTime.
 * Prisma returns Time fields as JavaScript Dates; the time component is
 * stored in the UTC hours/minutes regardless of server timezone.
 */
function fromTimeDate(d: Date): string {
  const h = String(d.getUTCHours()).padStart(2, '0');
  const m = String(d.getUTCMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

// ─── Overlap detection ───────────────────────────────────────────────────────

interface SlotRow {
  slotId:    number;
  startTime: Date;
  endTime:   Date;
}

/**
 * Returns true if [newStart, newEnd) overlaps with [existingStart, existingEnd).
 * Interval overlap: existing.start < new.end AND existing.end > new.start
 */
function overlaps(
  newStartMins: number,
  newEndMins:   number,
  existing:     SlotRow
): boolean {
  const exStart = toMins(fromTimeDate(existing.startTime));
  const exEnd   = toMins(fromTimeDate(existing.endTime));
  return exStart < newEndMins && exEnd > newStartMins;
}

// ─── Handlers ────────────────────────────────────────────────────────────────

const VALID_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
type ValidDay = typeof VALID_DAYS[number];

// GET /api/time-slots
// Optional: ?dayOfWeek=Monday  ?isActive=true
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const dayParam      = searchParams.get('dayOfWeek');
    const isActiveParam = searchParams.get('isActive');

    if (dayParam !== null && !VALID_DAYS.includes(dayParam as ValidDay)) {
      return NextResponse.json(
        { success: false, message: `Invalid dayOfWeek. Must be one of: ${VALID_DAYS.join(', ')}` },
        { status: 400 }
      );
    }

    const where: Record<string, unknown> = {};
    if (dayParam !== null)      where.dayOfWeek = dayParam;
    if (isActiveParam !== null) where.isActive  = isActiveParam === 'true';

    const slots = await prisma.timeSlot.findMany({
      where,
      orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
      include: {
        _count: {
          select: {
            facultyAvailability: true,
            timetableEntries:    true,
          },
        },
      },
    });

    // Serialize Time fields back to HH:MM strings for the frontend.
    // Prisma returns @db.Time(0) as JavaScript Date objects.
    const data = slots.map((s) => ({
      ...s,
      startTime: fromTimeDate(s.startTime as unknown as Date),
      endTime:   fromTimeDate(s.endTime as unknown as Date),
    }));

    return NextResponse.json({ success: true, data, count: data.length });
  } catch (error) {
    console.error('Get time slots error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to fetch time slots' },
      { status: 500 }
    );
  }
}

// POST /api/time-slots
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    const validation = timeSlotSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(validation.error) },
        { status: 400 }
      );
    }

    const data = validation.data;
    const dur  = durationMins(data.startTime, data.endTime);

    // Composite unique: [dayOfWeek, startTime]
    const existing = await prisma.timeSlot.findFirst({
      where: { dayOfWeek: data.dayOfWeek, startTime: toTimeDate(data.startTime) },
    });
    if (existing) {
      return NextResponse.json(
        {
          success: false,
          message: `A time slot starting at ${data.startTime} already exists on ${data.dayOfWeek}`,
        },
        { status: 409 }
      );
    }

    // Overlap check: no existing slot on the same day may overlap this range.
    const daySlots = await prisma.timeSlot.findMany({
      where:  { dayOfWeek: data.dayOfWeek },
      select: { slotId: true, startTime: true, endTime: true },
    });

    const newStart = toMins(data.startTime);
    const newEnd   = toMins(data.endTime);

    const conflict = daySlots.find((s) =>
      overlaps(newStart, newEnd, s as SlotRow)
    );
    if (conflict) {
      const cs = fromTimeDate(conflict.startTime as unknown as Date);
      const ce = fromTimeDate(conflict.endTime   as unknown as Date);
      return NextResponse.json(
        {
          success: false,
          message: `This slot overlaps with an existing slot on ${data.dayOfWeek} (${cs}–${ce})`,
        },
        { status: 409 }
      );
    }

    try {
      const slot = await prisma.timeSlot.create({
        data: {
          dayOfWeek:    data.dayOfWeek,
          startTime:    toTimeDate(data.startTime),
          endTime:      toTimeDate(data.endTime),
          slotLabel:    data.slotLabel,
          durationMins: dur,
        },
      });

      return NextResponse.json(
        {
          success: true,
          message: 'Time slot created successfully',
          data:    {
            ...slot,
            startTime: fromTimeDate(slot.startTime as unknown as Date),
            endTime:   fromTimeDate(slot.endTime   as unknown as Date),
          },
        },
        { status: 201 }
      );
    } catch (e: any) {
      if (e?.code === 'P2002') {
        return NextResponse.json(
          {
            success: false,
            message: `A time slot starting at ${data.startTime} already exists on ${data.dayOfWeek}`,
          },
          { status: 409 }
        );
      }
      throw e;
    }
  } catch (error) {
    console.error('Create time slot error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to create time slot' },
      { status: 500 }
    );
  }
}

// PUT /api/time-slots?id=
export async function PUT(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id || isNaN(parseInt(id, 10)) || parseInt(id, 10) <= 0) {
      return NextResponse.json(
        { success: false, message: 'Valid Slot ID required' },
        { status: 400 }
      );
    }

    const slotId = parseInt(id, 10);

    const existing = await prisma.timeSlot.findUnique({ where: { slotId } });
    if (!existing) {
      return NextResponse.json(
        { success: false, message: 'Time slot not found' },
        { status: 404 }
      );
    }

    const body = await request.json();

    // Step 1: validate individual field types
    const partialValidation = timeSlotUpdateSchema.safeParse(body);
    if (!partialValidation.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(partialValidation.error) },
        { status: 400 }
      );
    }

    const patch = partialValidation.data;

    // Step 2: merge patch onto existing values, run full schema for cross-field
    const existingStart = fromTimeDate(existing.startTime as unknown as Date);
    const existingEnd   = fromTimeDate(existing.endTime   as unknown as Date);

    const mergedStart = patch.startTime ?? existingStart;
    const mergedEnd   = patch.endTime   ?? existingEnd;
    const mergedDay   = patch.dayOfWeek ?? existing.dayOfWeek;
    const mergedLabel = patch.slotLabel ?? existing.slotLabel;

    const mergedValidation = timeSlotSchema.safeParse({
      dayOfWeek: mergedDay,
      startTime: mergedStart,
      endTime:   mergedEnd,
      slotLabel: mergedLabel,
    });
    if (!mergedValidation.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(mergedValidation.error) },
        { status: 400 }
      );
    }

    const dur = durationMins(mergedStart, mergedEnd);

    // Step 3: composite unique check if dayOfWeek or startTime is changing
    const dayOrTimeChanging =
      patch.dayOfWeek !== undefined || patch.startTime !== undefined;

    if (dayOrTimeChanging) {
      const duplicate = await prisma.timeSlot.findFirst({
        where: {
          dayOfWeek: mergedDay,
          startTime: toTimeDate(mergedStart),
          NOT: { slotId },
        },
      });
      if (duplicate) {
        return NextResponse.json(
          {
            success: false,
            message: `Another time slot starting at ${mergedStart} already exists on ${mergedDay}`,
          },
          { status: 409 }
        );
      }

      // Step 4: overlap check — only needed when day or times are changing
      const daySlots = await prisma.timeSlot.findMany({
        where:  { dayOfWeek: mergedDay, NOT: { slotId } },
        select: { slotId: true, startTime: true, endTime: true },
      });

      const newStart  = toMins(mergedStart);
      const newEnd    = toMins(mergedEnd);
      const conflict  = daySlots.find((s) => overlaps(newStart, newEnd, s as SlotRow));

      if (conflict) {
        const cs = fromTimeDate(conflict.startTime as unknown as Date);
        const ce = fromTimeDate(conflict.endTime   as unknown as Date);
        return NextResponse.json(
          {
            success: false,
            message: `This slot would overlap with an existing slot on ${mergedDay} (${cs}–${ce})`,
          },
          { status: 409 }
        );
      }
    }

    try {
      const slot = await prisma.timeSlot.update({
        where: { slotId },
        data: {
          ...(patch.dayOfWeek !== undefined && { dayOfWeek: patch.dayOfWeek }),
          ...(patch.startTime !== undefined && { startTime: toTimeDate(patch.startTime) }),
          ...(patch.endTime   !== undefined && { endTime:   toTimeDate(patch.endTime) }),
          ...(patch.slotLabel !== undefined && { slotLabel: patch.slotLabel }),
          ...(patch.isActive  !== undefined && { isActive:  patch.isActive }),
          // Always recompute durationMins whenever start or end changes,
          // or when neither changes (keep existing derived value via no-op).
          ...(
            (patch.startTime !== undefined || patch.endTime !== undefined)
              ? { durationMins: dur }
              : {}
          ),
        },
      });

      return NextResponse.json({
        success: true,
        message: 'Time slot updated successfully',
        data: {
          ...slot,
          startTime: fromTimeDate(slot.startTime as unknown as Date),
          endTime:   fromTimeDate(slot.endTime   as unknown as Date),
        },
      });
    } catch (e: any) {
      if (e?.code === 'P2002') {
        return NextResponse.json(
          {
            success: false,
            message: `Another time slot starting at ${mergedStart} already exists on ${mergedDay}`,
          },
          { status: 409 }
        );
      }
      throw e;
    }
  } catch (error) {
    console.error('Update time slot error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to update time slot' },
      { status: 500 }
    );
  }
}

// DELETE /api/time-slots?id= — hard delete with dependency guard
export async function DELETE(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id || isNaN(parseInt(id, 10)) || parseInt(id, 10) <= 0) {
      return NextResponse.json(
        { success: false, message: 'Valid Slot ID required' },
        { status: 400 }
      );
    }

    const slotId = parseInt(id, 10);

    const existing = await prisma.timeSlot.findUnique({
      where: { slotId },
      include: {
        _count: {
          select: {
            facultyAvailability: true,
            timetableEntries:    true,
          },
        },
      },
    });

    if (!existing) {
      return NextResponse.json(
        { success: false, message: 'Time slot not found' },
        { status: 404 }
      );
    }

    const c = existing._count;
    const blockers: string[] = [];
    if (c.facultyAvailability > 0) blockers.push(`${c.facultyAvailability} faculty availability record(s)`);
    if (c.timetableEntries    > 0) blockers.push(`${c.timetableEntries} timetable entry/entries`);

    if (blockers.length > 0) {
      return NextResponse.json(
        {
          success: false,
          message: `Cannot delete time slot: it is still linked to ${blockers.join(', ')}.`,
        },
        { status: 409 }
      );
    }

    try {
      await prisma.timeSlot.delete({ where: { slotId } });
    } catch (e: any) {
      if (e?.code === 'P2003') {
        return NextResponse.json(
          {
            success: false,
            message: 'Cannot delete time slot: it was just referenced by a schedule. Please refresh and try again.',
          },
          { status: 409 }
        );
      }
      throw e;
    }

    return NextResponse.json({
      success: true,
      message: 'Time slot deleted successfully',
    });
  } catch (error) {
    console.error('Delete time slot error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to delete time slot' },
      { status: 500 }
    );
  }
}