import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/db/pool'
import { requireRole } from '@/lib/auth/middleware'
import { getActiveClinicScope } from '@/lib/clinics/context'

export const runtime = 'nodejs'

// Business reports computed from existing data (Admin-only):
//  • Visits / appointment volume by month
//  • Revenue by month
//  • New contacts by month
//  • Appointments by calendar
// Scoped to the active clinic in Director View; all clinics in Clinic View.
export async function GET(request: NextRequest) {
  const auth = requireRole(request, ['Admin'])
  if (auth instanceof NextResponse) return auth

  const { searchParams } = new URL(request.url)
  const today = new Date().toISOString().slice(0, 10)
  // Default window: trailing 30 days.
  const to = searchParams.get('to') || today
  const from = searchParams.get('from') || new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10)

  const clinic = await getActiveClinicScope(auth.role, auth.email)
  const params: unknown[] = clinic ? [from, to, clinic] : [from, to]

  try {
    // ── Visits / volume from appointment cache, by month ────────────────────
    const apptClinicFilter = clinic ? ` AND p.clinic_id = $3` : ''
    const { rows: visitRows } = await query<{ month: string; total: number; attended: number }>(
      `SELECT to_char(date_trunc('month', a.appointment_date), 'YYYY-MM') AS month,
              COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE a.arrival_status IN ('checked-in','checked-out'))::int AS attended
         FROM ghl_appointments_cache a
    LEFT JOIN contacts p ON p.id = a.contact_id
        WHERE a.appointment_date BETWEEN $1 AND $2
          ${apptClinicFilter}
     GROUP BY 1
     ORDER BY 1`,
      params
    )
    const visitsTotal = visitRows.reduce((s, r) => s + r.total, 0)
    const visitsAttended = visitRows.reduce((s, r) => s + r.attended, 0)

    // ── Revenue over the period (payments joined to contacts), by month ─────
    const { rows: revRows } = await query<{ month: string; revenue: number; payment_count: number }>(
      `SELECT to_char(date_trunc('month', pay.payment_date), 'YYYY-MM') AS month,
              COALESCE(SUM(pay.amount), 0)::float AS revenue,
              COUNT(*)::int AS payment_count
         FROM payments pay
         JOIN contacts p ON p.id = pay.contact_id
        WHERE pay.payment_date BETWEEN $1 AND $2
          ${clinic ? ' AND p.clinic_id = $3' : ''}
     GROUP BY 1
     ORDER BY 1`,
      params
    )
    const revenueTotal = revRows.reduce((s, r) => s + r.revenue, 0)
    const paymentCount = revRows.reduce((s, r) => s + r.payment_count, 0)

    // ── New contacts by month ───────────────────────────────────────────────
    const { rows: newContactRows } = await query<{ month: string; count: number }>(
      `SELECT to_char(date_trunc('month', c.created_at), 'YYYY-MM') AS month,
              COUNT(*)::int AS count
         FROM contacts c
        WHERE c.deleted_at IS NULL
          AND c.created_at::date BETWEEN $1 AND $2
          ${clinic ? ' AND c.clinic_id = $3' : ''}
     GROUP BY 1
     ORDER BY 1`,
      params
    )
    const newContactsTotal = newContactRows.reduce((s, r) => s + r.count, 0)

    // ── Appointments by calendar ────────────────────────────────────────────
    // The cache stores only calendar_id; fall back to it as the display name.
    const { rows: calendarRows } = await query<{ calendar_name: string; count: number }>(
      `SELECT COALESCE(NULLIF(a.calendar_id, ''), 'Unknown') AS calendar_name,
              COUNT(*)::int AS count
         FROM ghl_appointments_cache a
    LEFT JOIN contacts p ON p.id = a.contact_id
        WHERE a.appointment_date BETWEEN $1 AND $2
          ${apptClinicFilter}
     GROUP BY 1
     ORDER BY count DESC`,
      params
    )

    return NextResponse.json({
      range: { from, to },
      scoped: !!clinic,
      summary: {
        visits: visitsTotal,
        visitsAttended,
        revenue: revenueTotal,
        paymentCount,
        newContacts: newContactsTotal,
      },
      visits: visitRows,
      revenue: revRows,
      newContacts: newContactRows,
      appointmentsByCalendar: calendarRows,
    })
  } catch (error: unknown) {
    console.error('[reports] error:', error)
    return NextResponse.json({ error: (error as Error).message }, { status: 500 })
  }
}
