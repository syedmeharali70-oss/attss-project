import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function GET() {
  try {
    // Test query: Users count karo
    const userCount = await prisma.user.count()

    // Test query: Buildings fetch karo
    const buildings = await prisma.building.findMany({
      take: 5
    })

    return NextResponse.json({
      success: true,
      message: 'Database connected successfully!',
      userCount,
      buildings,
      timestamp: new Date().toISOString()
    })
  } catch (error) {
    console.error('Database connection error:', error)
    return NextResponse.json({
      success: false,
      message: 'Database connection failed',
      error: error instanceof Error ? error.message : 'Unknown error'
    }, { status: 500 })
  }
}