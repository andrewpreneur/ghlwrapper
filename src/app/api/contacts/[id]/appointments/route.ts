import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/db/pool'
import { requireAuth } from '@/lib/auth/middleware'

export const runtime = 'nodejs'

// GET /api/contacts/:id/appointments — this contact's booked appointments.
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = requireAuth(request)
  if (auth instanceof NextResponse) return auth
  const { id } = await params

  const { rows } = await query(
    `SELECT id, appointment_date, appointment_time, treatment_type, status, provider_name
       FROM ghl_appointments_cache
      WHERE contact_id = $1 AND COALESCE(status, '') <> 'cancelled'
      ORDER BY appointment_date DESC, appointment_time DESC
      LIMIT 25`,
    [id]
  )
  return NextResponse.json({ appointments: rows })
}
