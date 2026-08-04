import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/db/pool'
import { requireAuth } from '@/lib/auth/middleware'
import { getGHLClient } from '@/lib/ghl/getClient'

export const runtime = 'nodejs'

export async function POST(request: NextRequest) {
  try {
    const auth = requireAuth(request)
    if (auth instanceof NextResponse) return auth
    const { appointmentId, ghlEventId } = await request.json()

    await query(
      `UPDATE ghl_appointments_cache
          SET status = 'confirmed', arrival_status = 'checked-in', updated_at = NOW()
        WHERE id = $1`,
      [appointmentId]
    )

    // Update in the CRM (two-way sync)
    try {
      const ghl = await getGHLClient()
      await ghl.updateAppointment(ghlEventId, { appointmentStatus: 'confirmed', ignoreFreeSlotValidation: true })
    } catch (ghlErr) {
      console.warn('CRM check-in update failed:', ghlErr)
    }

    return NextResponse.json({ success: true })
  } catch (error: unknown) {
    return NextResponse.json({ error: (error as Error).message }, { status: 500 })
  }
}
