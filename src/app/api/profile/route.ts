import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/db/pool'
import { requireAuth } from '@/lib/auth/middleware'
import { updateUserFields, ProfileError } from '@/lib/auth/profile'

export const runtime = 'nodejs'

// GET /api/profile — the current user's own editable profile.
export async function GET(request: NextRequest) {
  const auth = requireAuth(request)
  if (auth instanceof NextResponse) return auth
  const { rows } = await query(
    `SELECT id, email, full_name, phone, role FROM user_profiles WHERE id = $1`,
    [auth.id]
  )
  return NextResponse.json({ profile: rows[0] || { id: auth.id, email: auth.email, full_name: null, phone: null, role: auth.role } })
}

// PATCH /api/profile — update YOUR OWN name / email / phone.
export async function PATCH(request: NextRequest) {
  const auth = requireAuth(request)
  if (auth instanceof NextResponse) return auth
  try {
    const body = await request.json() as { full_name?: string; email?: string; phone?: string }
    const profile = await updateUserFields(auth.id, {
      full_name: body.full_name,
      email: body.email,
      phone: body.phone,
    })
    await query(
      `INSERT INTO audit_logs (user_id, action, resource_type, resource_id, new_value)
       VALUES ($1, 'PROFILE_UPDATED', 'user_profiles', $1, $2)`,
      [auth.id, JSON.stringify({ self: true })]
    ).catch(() => {})
    return NextResponse.json({ profile })
  } catch (e) {
    if (e instanceof ProfileError) return NextResponse.json({ error: e.message }, { status: e.status })
    return NextResponse.json({ error: (e as Error).message }, { status: 500 })
  }
}
