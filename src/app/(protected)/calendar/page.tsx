import { query } from '@/lib/db/pool'
import { CalendarClient } from '@/components/calendar/CalendarClient'
import { getGhlLocationId } from '@/lib/ghl/inviteWebhook'
import { ensureUsersCache, ensureProviderUserIdColumn } from '@/lib/ghl/users'
import { getActiveClinicId } from '@/lib/clinics/context'
import { format, startOfMonth, endOfMonth, subMonths, addMonths } from 'date-fns'

export default async function CalendarPage() {
  // Load a wide window (last month → 12 months out) so navigating the calendar
  // shows every synced appointment, not just the current month. The CRM sync
  // pulls a year forward, so this window contains all of it.
  const start = format(startOfMonth(subMonths(new Date(), 1)), 'yyyy-MM-dd')
  const end = format(endOfMonth(addMonths(new Date(), 12)), 'yyyy-MM-dd')
  const crmLocationId = await getGhlLocationId()

  // Make sure the provider-name plumbing exists so the query below is always valid.
  await ensureProviderUserIdColumn().catch(() => {})
  await ensureUsersCache().catch(() => {})
  const cid = await getActiveClinicId()

  // Resolve the contact by cached contact_id, and fall back to matching the
  // appointment's ghl_contact_id — so names still show when the contact was
  // synced as a contact after the appointment was cached.
  const { rows: appointments } = await query(
    `SELECT a.*,
            COALESCE(u.name, a.provider_name) AS provider_display,
            CASE WHEN pat.id IS NULL THEN NULL
                 ELSE json_build_object(
                   'id', pat.id,
                   'first_name', pat.first_name,
                   'last_name', pat.last_name,
                   'email', pat.email,
                   'primary_phone', pat.primary_phone
                 ) END AS contacts
       FROM ghl_appointments_cache a
       LEFT JOIN ghl_users_cache u ON u.ghl_user_id = a.provider_user_id
       LEFT JOIN LATERAL (
         SELECT p.* FROM contacts p
          WHERE p.deleted_at IS NULL
            AND (p.id = a.contact_id OR (a.contact_id IS NULL AND p.ghl_contact_id = a.ghl_contact_id))
          ORDER BY (p.id = a.contact_id) DESC
          LIMIT 1
       ) pat ON TRUE
      WHERE a.appointment_date >= $1 AND a.appointment_date <= $2
        AND a.status IS DISTINCT FROM 'cancelled'
        AND a.clinic_id IS NOT DISTINCT FROM $3
      ORDER BY a.appointment_date ASC, a.appointment_time ASC`,
    [start, end, cid]
  )

  return <CalendarClient appointments={appointments || []} crmLocationId={crmLocationId} />
}
