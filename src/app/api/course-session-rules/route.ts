import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  courseSessionRuleSchema,
  courseSessionRuleBase,
  courseSessionRuleUpdateSchema,
  formatZodErrors,
} from '@/lib/validation';

const VALID_COURSE_TYPES    = ['pure_theory', 'hybrid', 'pure_practical', 'short_course'] as const;
const VALID_ENTRY_TYPES     = ['theory', 'lab', 'tutorial'] as const;
const VALID_ROOM_TYPES_REQ  = ['lecture_hall', 'lab', 'seminar_room', 'any'] as const;

type ValidCourseType   = typeof VALID_COURSE_TYPES[number];
type ValidEntryType    = typeof VALID_ENTRY_TYPES[number];
type ValidRoomTypeReq  = typeof VALID_ROOM_TYPES_REQ[number];

// GET /api/course-session-rules
// Optional: ?courseType=hybrid  ?entryType=lab  ?roomTypeRequired=lab
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const courseTypeParam      = searchParams.get('courseType');
    const entryTypeParam       = searchParams.get('entryType');
    const roomTypeRequiredParam = searchParams.get('roomTypeRequired');

    if (courseTypeParam !== null && !VALID_COURSE_TYPES.includes(courseTypeParam as ValidCourseType)) {
      return NextResponse.json(
        { success: false, message: `Invalid courseType. Must be one of: ${VALID_COURSE_TYPES.join(', ')}` },
        { status: 400 }
      );
    }

    if (entryTypeParam !== null && !VALID_ENTRY_TYPES.includes(entryTypeParam as ValidEntryType)) {
      return NextResponse.json(
        { success: false, message: `Invalid entryType. Must be one of: ${VALID_ENTRY_TYPES.join(', ')}` },
        { status: 400 }
      );
    }

    if (roomTypeRequiredParam !== null && !VALID_ROOM_TYPES_REQ.includes(roomTypeRequiredParam as ValidRoomTypeReq)) {
      return NextResponse.json(
        { success: false, message: `Invalid roomTypeRequired. Must be one of: ${VALID_ROOM_TYPES_REQ.join(', ')}` },
        { status: 400 }
      );
    }

    const where: Record<string, unknown> = {};
    if (courseTypeParam !== null)       where.courseType       = courseTypeParam;
    if (entryTypeParam !== null)        where.entryType        = entryTypeParam;
    if (roomTypeRequiredParam !== null) where.roomTypeRequired  = roomTypeRequiredParam;

    const rules = await prisma.courseSessionRule.findMany({
      where,
      orderBy: [
        { courseType:    'asc' },
        { creditTheory:  'asc' },
        { creditLab:     'asc' },
        { entryType:     'asc' },
      ],
    });

    return NextResponse.json({
      success: true,
      data:    rules,
      count:   rules.length,
    });
  } catch (error) {
    console.error('Get course session rules error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to fetch course session rules' },
      { status: 500 }
    );
  }
}

// POST /api/course-session-rules
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    const validation = courseSessionRuleSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(validation.error) },
        { status: 400 }
      );
    }

    const data = validation.data;

    // Composite unique: [courseType, creditTheory, creditLab, entryType]
    const existing = await prisma.courseSessionRule.findFirst({
      where: {
        courseType:   data.courseType,
        creditTheory: data.creditTheory,
        creditLab:    data.creditLab,
        entryType:    data.entryType,
      },
    });
    if (existing) {
      return NextResponse.json(
        {
          success: false,
          message: 'A rule already exists for this combination of course type, credits, and entry type',
        },
        { status: 409 }
      );
    }

    try {
      const rule = await prisma.courseSessionRule.create({
        data: {
          courseType:       data.courseType,
          creditTheory:     data.creditTheory,
          creditLab:        data.creditLab,
          entryType:        data.entryType,
          sessionsPerWeek:  data.sessionsPerWeek,
          durationMins:     data.durationMins,
          roomTypeRequired: data.roomTypeRequired,
          notes:            data.notes ?? null,
        },
      });

      return NextResponse.json(
        { success: true, message: 'Course session rule created successfully', data: rule },
        { status: 201 }
      );
    } catch (e: any) {
      if (e?.code === 'P2002') {
        return NextResponse.json(
          {
            success: false,
            message: 'A rule already exists for this combination of course type, credits, and entry type',
          },
          { status: 409 }
        );
      }
      throw e;
    }
  } catch (error) {
    console.error('Create course session rule error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to create course session rule' },
      { status: 500 }
    );
  }
}

// PUT /api/course-session-rules?id=
export async function PUT(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id || isNaN(parseInt(id, 10)) || parseInt(id, 10) <= 0) {
      return NextResponse.json(
        { success: false, message: 'Valid Rule ID required' },
        { status: 400 }
      );
    }

    const ruleId = parseInt(id, 10);

    const existing = await prisma.courseSessionRule.findUnique({ where: { ruleId } });
    if (!existing) {
      return NextResponse.json(
        { success: false, message: 'Course session rule not found' },
        { status: 404 }
      );
    }

    const body = await request.json();

    // Step 1: validate individual field types and ranges
    const partialValidation = courseSessionRuleUpdateSchema.safeParse(body);
    if (!partialValidation.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(partialValidation.error) },
        { status: 400 }
      );
    }

    const patch = partialValidation.data;

    // Step 2: merge patch onto existing values and run the full schema
    // to enforce cross-field invariants even on partial updates.
    // Same merge-then-validate pattern established in the Course module.
    const merged = {
      courseType:       patch.courseType       ?? existing.courseType,
      creditTheory:     patch.creditTheory     ?? existing.creditTheory,
      creditLab:        patch.creditLab        ?? existing.creditLab,
      entryType:        patch.entryType        ?? existing.entryType,
      sessionsPerWeek:  patch.sessionsPerWeek  ?? existing.sessionsPerWeek,
      durationMins:     patch.durationMins     ?? existing.durationMins,
      roomTypeRequired: patch.roomTypeRequired ?? existing.roomTypeRequired,
      notes:            patch.notes            !== undefined ? patch.notes : existing.notes,
    };

    const mergedValidation = courseSessionRuleSchema.safeParse(merged);
    if (!mergedValidation.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(mergedValidation.error) },
        { status: 400 }
      );
    }

    // Step 3: composite uniqueness check if any identity field is changing
    const identityChanging =
      patch.courseType   !== undefined ||
      patch.creditTheory !== undefined ||
      patch.creditLab    !== undefined ||
      patch.entryType    !== undefined;

    if (identityChanging) {
      const duplicate = await prisma.courseSessionRule.findFirst({
        where: {
          courseType:   merged.courseType,
          creditTheory: merged.creditTheory,
          creditLab:    merged.creditLab,
          entryType:    merged.entryType,
          NOT: { ruleId },
        },
      });
      if (duplicate) {
        return NextResponse.json(
          {
            success: false,
            message: 'Another rule already exists for this combination of course type, credits, and entry type',
          },
          { status: 409 }
        );
      }
    }

    try {
      const rule = await prisma.courseSessionRule.update({
        where: { ruleId },
        data: {
          ...(patch.courseType       !== undefined && { courseType:       patch.courseType }),
          ...(patch.creditTheory     !== undefined && { creditTheory:     patch.creditTheory }),
          ...(patch.creditLab        !== undefined && { creditLab:        patch.creditLab }),
          ...(patch.entryType        !== undefined && { entryType:        patch.entryType }),
          ...(patch.sessionsPerWeek  !== undefined && { sessionsPerWeek:  patch.sessionsPerWeek }),
          ...(patch.durationMins     !== undefined && { durationMins:     patch.durationMins }),
          ...(patch.roomTypeRequired !== undefined && { roomTypeRequired: patch.roomTypeRequired }),
          ...(patch.notes            !== undefined && { notes:            patch.notes ?? null }),
        },
      });

      return NextResponse.json({
        success: true,
        message: 'Course session rule updated successfully',
        data:    rule,
      });
    } catch (e: any) {
      if (e?.code === 'P2002') {
        return NextResponse.json(
          {
            success: false,
            message: 'Another rule already exists for this combination of course type, credits, and entry type',
          },
          { status: 409 }
        );
      }
      throw e;
    }
  } catch (error) {
    console.error('Update course session rule error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to update course session rule' },
      { status: 500 }
    );
  }
}

// DELETE /api/course-session-rules?id=
// No FK children exist — safe hard delete with no dependency guard.
// No P2003 risk since nothing references ruleId.
export async function DELETE(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id || isNaN(parseInt(id, 10)) || parseInt(id, 10) <= 0) {
      return NextResponse.json(
        { success: false, message: 'Valid Rule ID required' },
        { status: 400 }
      );
    }

    const ruleId = parseInt(id, 10);

    const existing = await prisma.courseSessionRule.findUnique({ where: { ruleId } });
    if (!existing) {
      return NextResponse.json(
        { success: false, message: 'Course session rule not found' },
        { status: 404 }
      );
    }

    await prisma.courseSessionRule.delete({ where: { ruleId } });

    return NextResponse.json({
      success: true,
      message: 'Course session rule deleted successfully',
    });
  } catch (error) {
    console.error('Delete course session rule error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to delete course session rule' },
      { status: 500 }
    );
  }
}