import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/db/pool'
import { requireRole } from '@/lib/auth/middleware'
import { ACTIVE_CLINIC_COOKIE, isSuperAdmin } from '@/lib/clinics/context'

export const runtime = 'nodejs'

// POST /api/clinics/switch { clinic_id } — Director view: switch active clinic
export async function POST(request: NextRequest) {
  const auth = requireRole(request, ['Admin'])
  if (auth instanceof NextResponse) return auth
  if (!isSuperAdmin(auth.email)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const { clinic_id } = await request.json() as { clinic_id?: string }
  if (!clinic_id) return NextResponse.json({ error: 'clinic_id required' }, { status: 400 })

  const { rows } = await query<{ id: string; name: string }>(
    `SELECT id, name FROM clinics WHERE id = $1 LIMIT 1`,
    [clinic_id]
  )
  if (rows.length === 0) return NextResponse.json({ error: 'Clinic not found' }, { status: 404 })

  const prod = process.env.NODE_ENV === 'production'
  const res = NextResponse.json({ success: true, clinic: rows[0] })
  res.cookies.set(ACTIVE_CLINIC_COOKIE, clinic_id, {
    httpOnly: true, secure: prod, sameSite: prod ? 'none' : 'lax', path: '/', maxAge: 60 * 60 * 24 * 365,
  })
  return res
}
