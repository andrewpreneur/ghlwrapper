import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth/middleware'
import { getGHLClient } from '@/lib/ghl/getClient'

export const runtime = 'nodejs'

// GET /api/appointments/free-slots?calendarId=&days=14&timezone=America/Phoenix
// Returns available slots from the CRM so the UI can offer valid times before booking.
export async function GET(request: NextRequest) {
  const auth = requireAuth(request)
  if (auth instanceof NextResponse) return auth

  const { searchParams } = new URL(request.url)
  const calendarId = searchParams.get('calendarId')
  const days = Math.min(Number(searchParams.get('days') || 14), 31)
  const timezone = searchParams.get('timezone') || undefined
  if (!calendarId) return NextResponse.json({ error: 'calendarId required' }, { status: 400 })

  try {
    const crm = await getGHLClient()
    const startMs = Date.now()
    const endMs = startMs + days * 24 * 60 * 60 * 1000
    const raw = await crm.getFreeSlots(calendarId, startMs, endMs, timezone)

    // GHL returns { 'YYYY-MM-DD': { slots: [...] }, traceId, ... }. Flatten to a list.
    const slots: string[] = []
    for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(key) && val && Array.isArray((val as { slots?: string[] }).slots)) {
        slots.push(...((val as { slots: string[] }).slots))
      }
    }
    return NextResponse.json({ calendarId, count: slots.length, slots: slots.slice(0, 200), byDate: raw })
  } catch (err: unknown) {
    const ax = err as { response?: { data?: { message?: string } } }
    return NextResponse.json({ error: ax.response?.data?.message || (err as Error).message }, { status: 502 })
  }
}
