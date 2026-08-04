import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/db/pool'
import { requireAuth } from '@/lib/auth/middleware'
import { getGHLClient } from '@/lib/ghl/getClient'

export const runtime = 'nodejs'

// POST /api/appointments/checkout { appointmentId, ghlEventId? } — check a contact out.
export async function POST(request: NextRequest) {
  const auth = requireAuth(request)
  if (auth instanceof NextResponse) return auth
  const { appointmentId, ghlEventId } = await request.json()
  if (!appointmentId) return NextResponse.json({ error: 'appointmentId required' }, { status: 400 })

  await query(
    `UPDATE ghl_appointments_cache SET arrival_status = 'checked-out', status = 'completed', updated_at = NOW() WHERE id = $1`,
    [appointmentId]
  )
  if (ghlEventId) {
    try { const ghl = await getGHLClient(); await ghl.updateAppointment(ghlEventId, { appointmentStatus: 'showed', ignoreFreeSlotValidation: true }) }
    catch (e) { console.warn('CRM checkout update failed:', e) }
  }
  await query(
    `INSERT INTO audit_logs (user_id, action, resource_type, resource_id) VALUES ($1, 'CONTACT_CHECKED_OUT', 'ghl_appointments_cache', $2)`,
    [auth.id, appointmentId]
  ).catch(() => {})

  return NextResponse.json({ success: true })
}
