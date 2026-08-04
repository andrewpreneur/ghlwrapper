import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/db/pool'
import { getGHLClient } from '@/lib/ghl/getClient'
import { format, subDays, addDays } from 'date-fns'

export const runtime = 'nodejs'

export async function POST(_request: NextRequest) {
  try {
    const ghl = await getGHLClient()

    const start = format(subDays(new Date(), 1), "yyyy-MM-dd'T'00:00:00'Z'")
    const end = format(addDays(new Date(), 365), "yyyy-MM-dd'T'23:59:59'Z'")

    const events = await ghl.getAllAppointmentsForRange(start, end) as Record<string, unknown>[]
    let count = 0

    // Refresh the GHL user directory + ensure the columns. Appointments belong to
    // the active location so the calendar can be scoped per location.
    const { syncGhlUsers, ensureProviderUserIdColumn } = await import('@/lib/ghl/users')
    const { getActiveClinicId } = await import('@/lib/clinics/context')
    await ensureProviderUserIdColumn()
    const activeClinicId = await getActiveClinicId()
    const usersById = new Map<string, string>()
    try {
      await syncGhlUsers()
      const { rows } = await query<{ ghl_user_id: string; name: string | null }>(`SELECT ghl_user_id, name FROM ghl_users_cache`)
      for (const u of rows) if (u.name) usersById.set(u.ghl_user_id, u.name)
    } catch (e) {
      console.warn('Could not resolve GHL users for provider names:', (e as Error).message)
    }

    // One-time backfill: older rows stored the raw assignedUserId in
    // provider_name. Move it to provider_user_id and clear the id from the name.
    await query(
      `UPDATE ghl_appointments_cache
          SET provider_user_id = COALESCE(provider_user_id, provider_name),
              provider_name = NULL
        WHERE provider_user_id IS NULL AND provider_name ~ '^[A-Za-z0-9]{15,}$'`
    ).catch(() => {})

    for (const event of events) {
      const eventId = (event.id || event.eventId) as string
      if (!eventId) continue

      const ghlContactId = (event.contactId || event.contact_id) as string | undefined
      let contactId: string | null = null

      if (ghlContactId) {
        const { rows } = await query<{ id: string }>(
          `SELECT id FROM contacts WHERE ghl_contact_id = $1 LIMIT 1`,
          [ghlContactId]
        )
        contactId = rows[0]?.id || null
      }

      const startTime = (event.startTime || event.start_time) as string | undefined
      const datePart = startTime ? startTime.split('T')[0] : null
      const timePart = startTime ? startTime.split('T')[1] : null

      if (!datePart) continue

      let durationMinutes = (event.durationMinutes as number) || (event.duration as number) || 30
      if (event.endTime && event.startTime) {
        const ms = new Date(event.endTime as string).getTime() - new Date(event.startTime as string).getTime()
        if (ms > 0) durationMinutes = Math.round(ms / 60000)
      }

      try {
        const assignedUserId = event.assignedUserId ? String(event.assignedUserId) : null
        await query(
          `INSERT INTO ghl_appointments_cache
             (ghl_event_id, contact_id, ghl_contact_id, appointment_date, appointment_time,
              duration_minutes, treatment_type, provider_name, provider_user_id, clinic_id, status, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NOW())
           ON CONFLICT (ghl_event_id) DO UPDATE SET
             contact_id = EXCLUDED.contact_id,
             ghl_contact_id = EXCLUDED.ghl_contact_id,
             appointment_date = EXCLUDED.appointment_date,
             appointment_time = EXCLUDED.appointment_time,
             duration_minutes = EXCLUDED.duration_minutes,
             treatment_type = EXCLUDED.treatment_type,
             provider_name = EXCLUDED.provider_name,
             provider_user_id = EXCLUDED.provider_user_id,
             clinic_id = EXCLUDED.clinic_id,
             status = EXCLUDED.status,
             updated_at = NOW()`,
          [
            eventId,
            contactId,
            contactId || null,
            datePart,
            timePart?.slice(0, 8) || '00:00:00',
            durationMinutes,
            (event.title as string) || null,
            // Resolved provider name for display; raw id kept in provider_user_id.
            (assignedUserId ? usersById.get(assignedUserId) || null : null),
            assignedUserId,
            activeClinicId,
            (event.appointmentStatus as string) || 'confirmed',
          ]
        )
        count++
      } catch (upsertErr) {
        console.error('Failed to upsert event', eventId, upsertErr)
      }
    }

    return NextResponse.json({ success: true, count })
  } catch (error: unknown) {
    console.error('Appointment sync error:', error)
    return NextResponse.json({ error: (error as Error).message }, { status: 500 })
  }
}
