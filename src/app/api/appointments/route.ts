import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/db/pool'
import { requireAuth } from '@/lib/auth/middleware'
import { format, startOfMonth, endOfMonth, subMonths, addMonths } from 'date-fns'

export const runtime = 'nodejs'

export async function GET(request: NextRequest) {
  try {
    const auth = requireAuth(request)
    if (auth instanceof NextResponse) return auth

    const { searchParams } = new URL(request.url)
    // Default to a wide window (last month → 12 months out) so the calendar shows
    // every synced appointment, not just the current month.
    const start = searchParams.get('start') || format(startOfMonth(subMonths(new Date(), 1)), 'yyyy-MM-dd')
    const end = searchParams.get('end') || format(endOfMonth(addMonths(new Date(), 12)), 'yyyy-MM-dd')
    const { getActiveClinicId } = await import('@/lib/clinics/context')
    const cid = await getActiveClinicId()

    const { rows: appointments } = await query(
      `SELECT a.*,
              CASE WHEN p.id IS NULL THEN NULL
                   ELSE json_build_object(
                     'first_name', p.first_name,
                     'last_name', p.last_name,
                     'email', p.email,
                     'primary_phone', p.primary_phone
                   ) END AS contacts
         FROM ghl_appointments_cache a
         LEFT JOIN contacts p ON p.id = a.contact_id
        WHERE a.appointment_date >= $1 AND a.appointment_date <= $2
          AND a.clinic_id IS NOT DISTINCT FROM $3
        ORDER BY a.appointment_date ASC`,
      [start, end, cid]
    )

    return NextResponse.json({ appointments })
  } catch (error: unknown) {
    return NextResponse.json({ error: (error as Error).message }, { status: 500 })
  }
}
