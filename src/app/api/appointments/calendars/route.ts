import { NextResponse } from 'next/server'
import { getGHLClient } from '@/lib/ghl/getClient'

export async function GET() {
  try {
    const ghl = await getGHLClient()
    const calendars = await ghl.getCalendars()
    return NextResponse.json({ calendars })
  } catch (error: unknown) {
    const msg = (error as Error).message || 'Failed to load calendars'
    console.error('GET /api/appointments/calendars error:', msg)
    return NextResponse.json({ error: msg, calendars: [] }, { status: 500 })
  }
}
