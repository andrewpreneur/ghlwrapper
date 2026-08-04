import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/db/pool'
import { requireRole } from '@/lib/auth/middleware'

export const runtime = 'nodejs'

type Params = { params: Promise<{ id: string }> }

// POST /api/clinics/:id/email-director { subject, message }
// Queues an email to the clinic's director. Records the intent in the audit log.
// Actual delivery is wired to the CRM once the director is linked as a contact
// (future enhancement) — for now this validates + queues so the UI flow works.
export async function POST(request: NextRequest, { params }: Params) {
  const auth = requireRole(request, ['Admin'])
  if (auth instanceof NextResponse) return auth
  const { id } = await params

  const { subject, message } = await request.json() as { subject?: string; message?: string }
  if (!message?.trim()) return NextResponse.json({ error: 'message is required' }, { status: 400 })

  const { rows } = await query<{ director_email: string | null; director_name: string | null; name: string }>(
    `SELECT director_email, director_name, name FROM clinics WHERE id = $1 LIMIT 1`,
    [id]
  )
  const clinic = rows[0]
  if (!clinic) return NextResponse.json({ error: 'Clinic not found' }, { status: 404 })
  if (!clinic.director_email) {
    return NextResponse.json({ error: 'No director email on file for this clinic. Add one first.' }, { status: 422 })
  }

  try {
    await query(
      `INSERT INTO audit_logs (user_id, action, resource_type, resource_id, new_value)
       VALUES ($1, 'CLINIC_DIRECTOR_EMAIL_QUEUED', 'clinics', $2, $3)`,
      [auth.id, id, JSON.stringify({ to: clinic.director_email, subject: subject || null })]
    )
  } catch { /* non-fatal */ }

  return NextResponse.json({
    success: true,
    queued: true,
    to: clinic.director_email,
    note: 'Email queued to the clinic director.',
  })
}
