import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/db/pool'
import { requireAuth } from '@/lib/auth/middleware'
import { getGHLClient } from '@/lib/ghl/getClient'
import { addMinutes, parseISO } from 'date-fns'

export const runtime = 'nodejs'

export async function POST(request: NextRequest) {
  try {
    const auth = requireAuth(request)
    if (auth instanceof NextResponse) return auth

    const body = await request.json()
    const { contactId, calendarId, startTime, durationMinutes = 30, title } = body

    if (!contactId || !calendarId || !startTime) {
      return NextResponse.json({ error: 'contactId, calendarId, and startTime are required' }, { status: 400 })
    }

    const { rows: contactRows } = await query<{
      id: string; first_name: string; last_name: string; email: string | null; primary_phone: string | null; ghl_contact_id: string | null
    }>(
      `SELECT id, first_name, last_name, email, primary_phone, ghl_contact_id FROM contacts WHERE id = $1 LIMIT 1`,
      [contactId]
    )
    const contact = contactRows[0]

    if (!contact) return NextResponse.json({ error: 'Contact not found' }, { status: 404 })
    if (!contact.ghl_contact_id) {
      return NextResponse.json({ error: 'Contact has no CRM contact. Sync the contact to CRM first.' }, { status: 400 })
    }

    const ghl = await getGHLClient()
    const start = parseISO(startTime)
    const end = addMinutes(start, durationMinutes)
    const endTime = end.toISOString()

    let ghlAppointment: Record<string, unknown>
    try {
      ghlAppointment = await ghl.createAppointment({
        calendarId,
        contactId: contact.ghl_contact_id,
        startTime,
        endTime,
        title: title || `${contact.first_name} ${contact.last_name}`,
        appointmentStatus: 'confirmed',
      })
    } catch (err: unknown) {
      // CRM business-logic rejections (e.g. "slot no longer available", outside
      // calendar availability) are client errors, not 500s. Surface the CRM message.
      const ax = err as { response?: { status?: number; data?: { message?: string } } }
      const msg = ax.response?.data?.message || (err as Error).message || 'Booking failed'
      const isAvailability = /slot|available|availability|not open|outside/i.test(msg)
      return NextResponse.json(
        { error: msg, code: isAvailability ? 'slot_unavailable' : 'crm_error' },
        { status: isAvailability ? 409 : 422 }
      )
    }

    const eventId = ghlAppointment?.id || ghlAppointment?.eventId

    // Store the calendar-LOCAL wall clock, identical to how the sync path parses
    // GHL events (split the offset-form ISO). Formatting a UTC-parsed Date in the
    // server's timezone is what shifted 10am → 5pm. Prefer the CRM's echoed
    // startTime; fall back to what we sent.
    const isoSrc = (typeof ghlAppointment?.startTime === 'string' && ghlAppointment.startTime) || startTime
    const datePart = String(isoSrc).split('T')[0]
    const timePart = (String(isoSrc).split('T')[1] || '00:00:00').slice(0, 8)

    const { getActiveClinicId } = await import('@/lib/clinics/context')
    const { ensureProviderUserIdColumn } = await import('@/lib/ghl/users')
    await ensureProviderUserIdColumn()
    const bookClinicId = await getActiveClinicId()

    const { rows: cachedRows } = await query(
      `INSERT INTO ghl_appointments_cache
         (ghl_event_id, contact_id, ghl_contact_id, appointment_date, appointment_time,
          duration_minutes, treatment_type, clinic_id, status, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'confirmed', NOW())
       ON CONFLICT (ghl_event_id) DO UPDATE SET
         contact_id = EXCLUDED.contact_id,
         ghl_contact_id = EXCLUDED.ghl_contact_id,
         appointment_date = EXCLUDED.appointment_date,
         appointment_time = EXCLUDED.appointment_time,
         duration_minutes = EXCLUDED.duration_minutes,
         treatment_type = EXCLUDED.treatment_type,
         clinic_id = EXCLUDED.clinic_id,
         status = EXCLUDED.status,
         updated_at = NOW()
       RETURNING *`,
      [
        eventId || `local-${Date.now()}`,
        contactId,
        contact.ghl_contact_id,
        datePart,
        timePart,
        durationMinutes,
        title || null,
        bookClinicId,
      ]
    )
    const cached = {
      ...cachedRows[0],
      contacts: {
        first_name: contact.first_name,
        last_name: contact.last_name,
        email: contact.email,
        primary_phone: contact.primary_phone,
      },
    }

    return NextResponse.json({ appointment: cached })
  } catch (error: unknown) {
    return NextResponse.json({ error: (error as Error).message }, { status: 500 })
  }
}
