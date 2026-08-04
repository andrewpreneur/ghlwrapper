import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/db/pool'
import { partnerKeyValid } from '@/lib/auth/partner'
import { createUser, CreateUserError } from '@/lib/auth/users'
import { readJsonBody } from '@/lib/http/body'

export const runtime = 'nodejs'

// POST /api/partner/users — create a login.
// Body: { email*, password?, full_name?, role?(Admin|Provider|Staff, default Staff),
//         clinic_id? (home location) }
// Returns the created user + the password to deliver (generated if none given).
export async function POST(request: NextRequest) {
  if (!partnerKeyValid(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const { obj: body, keys } = await readJsonBody(request)
    if (!body.email || !String(body.email).trim()) {
      return NextResponse.json(
        { error: 'email is required', received_keys: keys, hint: 'Send a JSON body like {"email":"x@y.com","role":"Provider"} with Content-Type: application/json (not a stringified JSON).' },
        { status: 400 }
      )
    }
    const result = await createUser({
      email: body.email as string,
      password: (body.password as string) ?? null,
      full_name: (body.full_name as string) ?? null,
      role: body.role as string,
      clinic_id: (body.clinic_id ?? body.location_id ?? null) as string | null,
      clinic_name: (body.clinic_name ?? body.location_name ?? null) as string | null,
    })

    await query(
      `INSERT INTO audit_logs (user_id, action, resource_type, resource_id, new_value)
       VALUES (NULL, 'PARTNER_USER_CREATED', 'user_profiles', $1, $2)`,
      [result.userId, JSON.stringify({ email: result.email, role: body.role || 'Staff', via: 'partner_api' })]
    ).catch(() => {})

    return NextResponse.json({
      success: true,
      user_id: result.userId,
      email: result.email,
      password: result.password,
      password_generated: result.generated,
    })
  } catch (err: unknown) {
    if (err instanceof CreateUserError) return NextResponse.json({ error: err.message }, { status: err.status })
    return NextResponse.json({ error: (err as Error).message }, { status: 500 })
  }
}

// GET /api/partner/users — list users (read data out).
export async function GET(request: NextRequest) {
  if (!partnerKeyValid(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const { rows } = await query(
      `SELECT id, email, full_name, role, practice_id AS clinic_id, is_active, created_at
         FROM user_profiles ORDER BY created_at DESC LIMIT 500`
    )
    return NextResponse.json({ users: rows })
  } catch (err: unknown) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 })
  }
}
