import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/db/pool'
import { requireAuth } from '@/lib/auth/middleware'
import { getGHLClient } from '@/lib/ghl/getClient'

export const runtime = 'nodejs'

// POST /api/appointments/noshow — mark an appointment as a no-show, both locally
// and in the CRM (GHL appointmentStatus 'noshow').
// Body: { appointmentId, ghlEventId }
export async function POST(request: NextRequest) {
  try {
    const auth = requireAuth(request)
    if (auth instanceof NextResponse) return auth
    const { appointmentId, ghlEventId } = await request.json()

    const { rows } = await query<{ id: string }>(
      `UPDATE ghl_appointments_cache
          SET status = 'noshow', arrival_status = 'no-show', updated_at = NOW()
        WHERE id = $1
      RETURNING id`,
      [appointmentId]
    )
    if (!rows[0]) return NextResponse.json({ error: 'Appointment not found' }, { status: 404 })

    // Update the CRM (two-way sync).
    try {
      const ghl = await getGHLClient()
      await ghl.updateAppointment(ghlEventId, { appointmentStatus: 'noshow', ignoreFreeSlotValidation: true })
    } catch (ghlErr) {
      console.warn('CRM no-show update failed:', ghlErr)
    }

    await query(
      `INSERT INTO audit_logs (user_id, action, resource_type, resource_id)
       VALUES ($1, 'APPOINTMENT_NOSHOW', 'ghl_appointments_cache', $2)`,
      [auth.id, appointmentId]
    ).catch(() => {})

    return NextResponse.json({ success: true })
  } catch (error: unknown) {
    return NextResponse.json({ error: (error as Error).message }, { status: 500 })
  }
}
