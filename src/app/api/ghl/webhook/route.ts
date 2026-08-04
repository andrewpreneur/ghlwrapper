import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/db/pool'

export const runtime = 'nodejs'

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()

    // Log the webhook
    await query(
      `INSERT INTO ghl_webhook_logs (event_type, payload, received_at)
       VALUES ($1, $2::jsonb, NOW())`,
      [body.event || body.type || 'unknown', JSON.stringify(body)]
    )

    const event = body.event || body.type

    if (event === 'appointment.created' || event === 'CalendarEventCreate') {
      const appt = body.appointment || body
      const { rows: contactRows } = await query<{ id: string }>(
        `SELECT id FROM contacts WHERE ghl_contact_id = $1 LIMIT 1`,
        [appt.contactId]
      )
      const contactId = contactRows[0]?.id || null

      // Resolve the provider name from the users cache (falls back to null so an
      // incoming appointment never shows a raw GHL user id).
      const { ensureProviderUserIdColumn, ensureUsersCache } = await import('@/lib/ghl/users')
      await ensureProviderUserIdColumn()
      await ensureUsersCache()
      const assignedUserId = appt.assignedUserId ? String(appt.assignedUserId) : null
      let providerName: string | null = null
      if (assignedUserId) {
        const { rows } = await query<{ name: string | null }>(
          `SELECT name FROM ghl_users_cache WHERE ghl_user_id = $1 LIMIT 1`, [assignedUserId]
        )
        providerName = rows[0]?.name || null
      }

      // Resolve the owning location from the appointment's GHL location id (which
      // clinic connected that CRM), falling back to the primary clinic.
      const evtLocationId = (appt.locationId || body.locationId || appt.location_id) as string | undefined
      let apptClinicId: string | null = null
      if (evtLocationId) {
        const { rows } = await query<{ clinic_id: string | null }>(
          `SELECT clinic_id FROM integrations_config WHERE integration_name = 'GoHighLevel' AND config_data->>'locationId' = $1 LIMIT 1`,
          [String(evtLocationId)]
        )
        apptClinicId = rows[0]?.clinic_id ?? null
      }
      if (!apptClinicId) {
        const { rows } = await query<{ id: string }>(`SELECT id FROM clinics WHERE is_primary LIMIT 1`)
        apptClinicId = rows[0]?.id ?? null
      }

      await query(
        `INSERT INTO ghl_appointments_cache
           (ghl_event_id, contact_id, ghl_contact_id, appointment_date, appointment_time,
            duration_minutes, treatment_type, provider_name, provider_user_id, clinic_id, calendar_id, status, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'confirmed', NOW())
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
           calendar_id = EXCLUDED.calendar_id,
           status = EXCLUDED.status,
           updated_at = NOW()`,
        [
          appt.id || appt.appointmentId,
          contactId,
          appt.contactId,
          appt.startTime?.split('T')[0] || appt.date,
          appt.startTime?.split('T')[1]?.slice(0, 8) || appt.time,
          appt.durationMinutes || 30,
          appt.title || appt.calendarName,
          providerName,
          assignedUserId,
          apptClinicId,
          appt.calendarId,
        ]
      )
    }

    if (event === 'appointment.cancelled' || event === 'CalendarEventDelete') {
      const eventId = body.appointment?.id || body.appointmentId
      if (eventId) {
        await query(
          `UPDATE ghl_appointments_cache SET status = 'cancelled', updated_at = NOW() WHERE ghl_event_id = $1`,
          [eventId]
        )
      }
    }

    if (event === 'contact.updated' || event === 'ContactUpdate') {
      const contact = body.contact || body
      if (contact.id) {
        await query(
          `UPDATE contacts
              SET email = $1, primary_phone = $2, first_name = $3, last_name = $4, updated_at = NOW()
            WHERE ghl_contact_id = $5`,
          [
            contact.email,
            contact.phone,
            contact.firstName || contact.first_name,
            contact.lastName || contact.last_name,
            contact.id,
          ]
        )
      }
    }

    if (event === 'order.created' || event === 'OpportunityCreate') {
      await query(
        `UPDATE ghl_webhook_logs SET processed = TRUE, processed_at = NOW() WHERE event_type = $1`,
        [event]
      )
    }

    return NextResponse.json({ received: true }, { status: 200 })
  } catch (error: unknown) {
    console.error('Webhook error:', error)
    return NextResponse.json({ error: 'Webhook processing failed' }, { status: 500 })
  }
}
