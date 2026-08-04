import { NextRequest, NextResponse } from 'next/server'
import { getAuthUser } from '@/lib/auth/middleware'
import { query } from '@/lib/db/pool'

export const runtime = 'nodejs'

export async function GET(request: NextRequest) {
  const auth = getAuthUser(request)
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  // Enrich with the profile record (full_name, phone, etc.).
  const { rows } = await query(
    `SELECT id, email, full_name, phone, timezone, role, practice_id, created_at, updated_at
       FROM user_profiles WHERE id = $1 LIMIT 1`,
    [auth.id]
  )

  const profile = rows[0] ?? {
    id: auth.id,
    email: auth.email,
    full_name: null,
    phone: null,
    timezone: null,
    role: auth.role,
    practice_id: null,
  }

  return NextResponse.json({ user: profile })
}
