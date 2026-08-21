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
    // Log the raw error server-side only — never return DB internals
    // (connection strings, table/column names, driver messages) to a client.
    console.error('Database connection error:', error)
    return NextResponse.json({
      success: false,
      message: 'Database connection failed',
    }, { status: 500 })
  }
}