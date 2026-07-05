import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  softConstraintConfigSchema,
  softConstraintConfigUpdateSchema,
  formatZodErrors,
} from '@/lib/validation';

// GET /api/soft-constraint-configs
// Supports: ?sessionId=1  ?sessionId=null (global)  ?isActive=true
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const sessionIdParam = searchParams.get('sessionId');
    const isActiveParam  = searchParams.get('isActive');

    const where: Record<string, unknown> = {};

    if (sessionIdParam !== null) {
      if (sessionIdParam === 'null' || sessionIdParam === '') {
        // Explicit request for global template rows (sessionId IS NULL)
        where.sessionId = null;
      } else {
        const parsed = parseInt(sessionIdParam, 10);
        if (isNaN(parsed) || parsed <= 0) {
          return NextResponse.json(
            { success: false, message: 'sessionId must be a positive integer or "null" for global configs' },
            { status: 400 }
          );
        }
        where.sessionId = parsed;
      }
    }

    if (isActiveParam !== null) where.isActive = isActiveParam === 'true';

    const configs = await prisma.softConstraintConfig.findMany({
      where,
      orderBy: [{ sessionId: 'asc' }, { constraintName: 'asc' }],
      include: {
        session: {
          select: {
            sessionId: true,
            status:    true,
            algorithm: true,
            term: { select: { termId: true, label: true } },
          },
        },
      },
    });

    return NextResponse.json({
      success: true,
      data:    configs,
      count:   configs.length,
    });
  } catch (error) {
    console.error('Get soft constraint configs error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to fetch soft constraint configurations' },
      { status: 500 }
    );
  }
}

// POST /api/soft-constraint-configs
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    const validation = softConstraintConfigSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(validation.error) },
        { status: 400 }
      );
    }

    const data = validation.data;

    // Verify session exists and check status if sessionId provided
    if (data.sessionId != null) {
      const session = await prisma.schedulingSession.findUnique({
        where: { sessionId: data.sessionId },
      });
      if (!session) {
        return NextResponse.json(
          { success: false, message: 'Scheduling session not found' },
          { status: 404 }
        );
      }
      if (session.status === 'running') {
        return NextResponse.json(
          { success: false, message: 'Cannot add configuration while the scheduling session is running' },
          { status: 409 }
        );
      }
      if (session.status === 'published') {
        return NextResponse.json(
          { success: false, message: 'Cannot modify configuration for a published scheduling session' },
          { status: 409 }
        );
      }
    }

    // Composite unique pre-check — handles nullable sessionId correctly
    const existing = await prisma.softConstraintConfig.findFirst({
      where: {
        sessionId:      data.sessionId ?? null,
        constraintName: data.constraintName,
      },
    });
    if (existing) {
      const scope = data.sessionId != null ? `session #${data.sessionId}` : 'global template';
      return NextResponse.json(
        {
          success: false,
          message: `A configuration for "${data.constraintName}" already exists in the ${scope}`,
        },
        { status: 409 }
      );
    }

    try {
      const config = await prisma.softConstraintConfig.create({
        data: {
          sessionId:      data.sessionId ?? null,
          constraintName: data.constraintName,
          weight:         data.weight,
          description:    data.description ?? null,
          isActive:       data.isActive ?? true,
        },
        include: {
          session: {
            select: {
              sessionId: true, status: true, algorithm: true,
              term: { select: { termId: true, label: true } },
            },
          },
        },
      });

      return NextResponse.json(
        { success: true, message: 'Soft constraint configuration created successfully', data: config },
        { status: 201 }
      );
    } catch (e: any) {
      if (e?.code === 'P2002') {
        const scope = data.sessionId != null ? `session #${data.sessionId}` : 'global template';
        return NextResponse.json(
          {
            success: false,
            message: `A configuration for "${data.constraintName}" already exists in the ${scope}`,
          },
          { status: 409 }
        );
      }
      throw e;
    }
  } catch (error) {
    console.error('Create soft constraint config error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to create soft constraint configuration' },
      { status: 500 }
    );
  }
}

// PUT /api/soft-constraint-configs?id=
export async function PUT(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id || isNaN(parseInt(id, 10)) || parseInt(id, 10) <= 0) {
      return NextResponse.json(
        { success: false, message: 'Valid Config ID required' },
        { status: 400 }
      );
    }

    const configId = parseInt(id, 10);

    const existing = await prisma.softConstraintConfig.findUnique({
      where: { configId },
      include: {
        session: { select: { sessionId: true, status: true } },
      },
    });
    if (!existing) {
      return NextResponse.json(
        { success: false, message: 'Soft constraint configuration not found' },
        { status: 404 }
      );
    }

    // Business rules: protect running/published sessions
    if (existing.session) {
      if (existing.session.status === 'running') {
        return NextResponse.json(
          { success: false, message: 'Cannot modify configuration while the scheduling session is running' },
          { status: 409 }
        );
      }
      if (existing.session.status === 'published') {
        return NextResponse.json(
          { success: false, message: 'Cannot modify configuration for a published scheduling session' },
          { status: 409 }
        );
      }
    }

    const body = await request.json();
    const validation = softConstraintConfigUpdateSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(validation.error) },
        { status: 400 }
      );
    }

    const patch = validation.data;

    // If constraintName is changing, check the composite unique for the
    // existing sessionId (which cannot be changed via PUT — identity field).
    if (patch.constraintName !== undefined && patch.constraintName !== existing.constraintName) {
      const duplicate = await prisma.softConstraintConfig.findFirst({
        where: {
          sessionId:      existing.sessionId,
          constraintName: patch.constraintName,
          NOT:            { configId },
        },
      });
      if (duplicate) {
        const scope = existing.sessionId != null ? `session #${existing.sessionId}` : 'global template';
        return NextResponse.json(
          {
            success: false,
            message: `Another configuration for "${patch.constraintName}" already exists in the ${scope}`,
          },
          { status: 409 }
        );
      }
    }

    const config = await prisma.softConstraintConfig.update({
      where: { configId },
      data: {
        ...(patch.constraintName !== undefined && { constraintName: patch.constraintName }),
        ...(patch.weight         !== undefined && { weight:         patch.weight }),
        ...(patch.description    !== undefined && { description:    patch.description ?? null }),
        ...(patch.isActive       !== undefined && { isActive:       patch.isActive }),
        // sessionId is intentionally not updatable — it's an identity field
      },
      include: {
        session: {
          select: {
            sessionId: true, status: true, algorithm: true,
            term: { select: { termId: true, label: true } },
          },
        },
      },
    });

    return NextResponse.json({
      success: true,
      message: 'Soft constraint configuration updated successfully',
      data:    config,
    });
  } catch (error) {
    console.error('Update soft constraint config error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to update soft constraint configuration' },
      { status: 500 }
    );
  }
}

// DELETE /api/soft-constraint-configs?id=
// No FK children — always safe once protection checks pass.
export async function DELETE(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id || isNaN(parseInt(id, 10)) || parseInt(id, 10) <= 0) {
      return NextResponse.json(
        { success: false, message: 'Valid Config ID required' },
        { status: 400 }
      );
    }

    const configId = parseInt(id, 10);

    const existing = await prisma.softConstraintConfig.findUnique({
      where: { configId },
      include: {
        session: { select: { sessionId: true, status: true } },
      },
    });
    if (!existing) {
      return NextResponse.json(
        { success: false, message: 'Soft constraint configuration not found' },
        { status: 404 }
      );
    }

    // Protect running/published sessions
    if (existing.session) {
      if (existing.session.status === 'running') {
        return NextResponse.json(
          { success: false, message: 'Cannot delete configuration while the scheduling session is running' },
          { status: 409 }
        );
      }
      if (existing.session.status === 'published') {
        return NextResponse.json(
          { success: false, message: 'Cannot delete configuration for a published scheduling session' },
          { status: 409 }
        );
      }
    }

    await prisma.softConstraintConfig.delete({ where: { configId } });

    return NextResponse.json({
      success: true,
      message: 'Soft constraint configuration deleted successfully',
    });
  } catch (error) {
    console.error('Delete soft constraint config error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to delete soft constraint configuration' },
      { status: 500 }
    );
  }
}