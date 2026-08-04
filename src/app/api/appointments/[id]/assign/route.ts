import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/db/pool'
import { requireAuth } from '@/lib/auth/middleware'
import { getGHLClient } from '@/lib/ghl/getClient'
import { ensureProviderUserIdColumn } from '@/lib/ghl/users'

export const runtime = 'nodejs'

// POST /api/appointments/:id/assign — reassign an appointment to another staff
// member (GHL user). Updates GHL via the API, then mirrors locally.
// :id is the ghl_appointments_cache row id. Body: { assignedUserId }
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = requireAuth(request)
  if (auth instanceof NextResponse) return auth
  const { id } = await params
  const { assignedUserId } = (await request.json()) as { assignedUserId?: string }

  if (!assignedUserId) return NextResponse.json({ error: 'assignedUserId required' }, { status: 400 })

  await ensureProviderUserIdColumn()

  const { rows } = await query<{ ghl_event_id: string | null }>(
    `SELECT ghl_event_id FROM ghl_appointments_cache WHERE id = $1 LIMIT 1`,
    [id]
  )
  const ghlEventId = rows[0]?.ghl_event_id
  if (!ghlEventId) return NextResponse.json({ error: 'Appointment not found' }, { status: 404 })

  // Reassign in the CRM. ignoreFreeSlotValidation stops GHL from rejecting the
  // edit with "slot no longer available" when the new assignee's availability is
  // re-checked (we're only changing the owner, not the time).
  try {
    const ghl = await getGHLClient()
    await ghl.updateAppointment(ghlEventId, { assignedUserId, ignoreFreeSlotValidation: true })
  } catch (e) {
    const msg = (e as Error).message || ''
    // A bad/legacy/test event id can't be reassigned in the CRM.
    if (/event id is invalid|not found/i.test(msg)) {
      return NextResponse.json(
        { error: 'This appointment isn’t linked to a real CRM event (likely test data). Reassignment only works for appointments synced from your CRM.' },
        { status: 400 }
      )
    }
    // GHL rejects assigning a user who isn't on the calendar's team.
    if (/not part of (the )?calendar team|calendar team/i.test(msg)) {
      return NextResponse.json(
        { error: 'This provider isn’t on this appointment’s calendar team in your CRM. Add them to the calendar (CRM → Calendars → open the calendar → Team / Members), then reassign.' },
        { status: 400 }
      )
    }
    return NextResponse.json({ error: `CRM reassignment failed: ${msg}` }, { status: 502 })
  }

  // Resolve the new provider's display name and mirror locally.
  const { rows: nameRows } = await query<{ name: string | null }>(
    `SELECT name FROM ghl_users_cache WHERE ghl_user_id = $1 LIMIT 1`,
    [assignedUserId]
  )
  const providerName = nameRows[0]?.name || null

  await query(
    `UPDATE ghl_appointments_cache SET provider_user_id = $1, provider_name = $2, updated_at = NOW() WHERE id = $3`,
    [assignedUserId, providerName, id]
  )

  await query(
    `INSERT INTO audit_logs (user_id, action, resource_type, resource_id, new_value)
     VALUES ($1, 'APPOINTMENT_REASSIGNED', 'ghl_appointments_cache', $2, $3)`,
    [auth.id, id, JSON.stringify({ assignedUserId, provider_name: providerName })]
  ).catch(() => {})

  return NextResponse.json({ success: true, provider_name: providerName, provider_user_id: assignedUserId })
}
