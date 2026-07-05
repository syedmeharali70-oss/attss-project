import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/get-user';
import { createSuccessResponse, createErrorResponse } from '@/lib/auth';

export async function GET(request: NextRequest) {
  try {
    const user = await getCurrentUser(request);

    if (!user || !user.isActive) {
      return NextResponse.json(
        createErrorResponse('Authentication required', 401),
        { status: 401 }
      );
    }

    return NextResponse.json(
      createSuccessResponse(
        {
          id: user.userId,
          name: user.name,
          email: user.email,
          role: user.role.toUpperCase(),
        },
        'Authenticated'
      )
    );
  } catch (error) {
    console.error('Auth me error:', error);
    return NextResponse.json(
      createErrorResponse('Server error', 500),
      { status: 500 }
    );
  }
}