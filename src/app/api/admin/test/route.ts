import { NextRequest, NextResponse } from 'next/server';

export async function GET(request: NextRequest) {
  const userId = request.headers.get('x-user-id');
  const userRole = request.headers.get('x-user-role');

  console.log('[test endpoint] User ID:', userId, 'Role:', userRole);

  return NextResponse.json({
    success: true,
    message: 'Admin endpoint accessed',
    userId,
    userRole,
  });
}
