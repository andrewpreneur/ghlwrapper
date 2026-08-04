import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/db/pool'
import { requireRole } from '@/lib/auth/middleware'
import { isSuperAdmin } from '@/lib/clinics/context'

export const runtime = 'nodejs'

type Params = { params: Promise<{ id: string }> }

// GET /api/clinics/:id — single clinic with contact count + revenue
export async function GET(request: NextRequest, { params }: Params) {
  const auth = requireRole(request, ['Admin'])
  if (auth instanceof NextResponse) return auth
  if (!isSuperAdmin(auth.email)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const { id } = await params

  const { rows } = await query(
    `SELECT c.*,
            (SELECT count(*) FROM contacts p WHERE p.clinic_id = c.id AND p.deleted_at IS NULL)::int AS contact_count,
            COALESCE((SELECT SUM(pay.amount) FROM payments pay
                        JOIN contacts p2 ON p2.id = pay.contact_id
                       WHERE p2.clinic_id = c.id), 0)::numeric AS total_revenue
       FROM clinics c WHERE c.id = $1 LIMIT 1`,
    [id]
  )
  if (rows.length === 0) return NextResponse.json({ error: 'Clinic not found' }, { status: 404 })
  return NextResponse.json({ clinic: rows[0] })
}

// PATCH /api/clinics/:id — update editable fields
const EDITABLE = ['name', 'email', 'phone', 'address_street', 'city', 'state', 'zip', 'director_name', 'director_email', 'revenue_goal', 'status'] as const

export async function PATCH(request: NextRequest, { params }: Params) {
  const auth = requireRole(request, ['Admin'])
  if (auth instanceof NextResponse) return auth
  if (!isSuperAdmin(auth.email)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const { id } = await params

  let body: Record<string, unknown>
  try { body = await request.json() } catch { return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 }) }

  const sets: string[] = []
  const vals: unknown[] = []
  let i = 1
  for (const field of EDITABLE) {
    if (field in body) {
      sets.push(`${field} = $${i++}`)
      vals.push(field === 'revenue_goal' ? (body[field] != null ? Number(body[field]) : null) : (body[field] ?? null))
    }
  }
  if (sets.length === 0) return NextResponse.json({ error: 'No editable fields provided' }, { status: 400 })

  sets.push(`updated_at = NOW()`)
  vals.push(id)
  const { rows } = await query(
    `UPDATE clinics SET ${sets.join(', ')} WHERE id = $${i} RETURNING *`,
    vals
  )
  if (rows.length === 0) return NextResponse.json({ error: 'Clinic not found' }, { status: 404 })
  return NextResponse.json({ clinic: rows[0] })
}

// DELETE /api/clinics/:id — soft-delete a location (status inactive). Super admin
// only. The primary clinic cannot be deleted.
export async function DELETE(request: NextRequest, { params }: Params) {
  const auth = requireRole(request, ['Admin'])
  if (auth instanceof NextResponse) return auth
  if (!isSuperAdmin(auth.email)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const { id } = await params

  const { rows: pr } = await query<{ is_primary: boolean }>(`SELECT is_primary FROM clinics WHERE id = $1 LIMIT 1`, [id])
  if (!pr[0]) return NextResponse.json({ error: 'Clinic not found' }, { status: 404 })
  if (pr[0].is_primary) return NextResponse.json({ error: 'The primary location cannot be deleted.' }, { status: 400 })

  await query(`UPDATE clinics SET status = 'inactive', updated_at = NOW() WHERE id = $1`, [id])
  await query(
    `INSERT INTO audit_logs (user_id, action, resource_type, resource_id) VALUES ($1, 'CLINIC_DELETED', 'clinics', $2)`,
    [auth.id, id]
  ).catch(() => {})
  return NextResponse.json({ success: true })
}
