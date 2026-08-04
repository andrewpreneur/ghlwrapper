import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/db/pool'
import { requireRole } from '@/lib/auth/middleware'
import { isSuperAdmin, ensureUserLocations } from '@/lib/clinics/context'

export const runtime = 'nodejs'

// GET /api/users/:id/locations — the clinic ids a (super-admin) user is scoped to.
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = requireRole(request, ['Admin'])
  if (auth instanceof NextResponse) return auth
  if (!isSuperAdmin(auth.email)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const { id } = await params
  await ensureUserLocations()
  const { rows } = await query<{ clinic_id: string }>(`SELECT clinic_id FROM user_locations WHERE user_id = $1`, [id])
  return NextResponse.json({ clinic_ids: rows.map((r) => r.clinic_id) })
}

// PUT /api/users/:id/locations { clinic_ids: [] } — replace a super admin's
// location access. Empty array = access to ALL locations.
export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = requireRole(request, ['Admin'])
  if (auth instanceof NextResponse) return auth
  if (!isSuperAdmin(auth.email)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const { id } = await params
  const { clinic_ids } = (await request.json()) as { clinic_ids?: string[] }
  await ensureUserLocations()

  await query(`DELETE FROM user_locations WHERE user_id = $1`, [id])
  for (const cid of clinic_ids || []) {
    await query(`INSERT INTO user_locations (user_id, clinic_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [id, cid])
  }
  await query(
    `INSERT INTO audit_logs (user_id, action, resource_type, resource_id, new_value)
     VALUES ($1, 'USER_LOCATION_ACCESS_SET', 'user_profiles', $2, $3)`,
    [auth.id, id, JSON.stringify({ clinic_ids: clinic_ids || [] })]
  ).catch(() => {})
  return NextResponse.json({ success: true, clinic_ids: clinic_ids || [] })
}
