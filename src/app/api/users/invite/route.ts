import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/db/pool'
import { requireRole } from '@/lib/auth/middleware'
import { createUser, CreateUserError } from '@/lib/auth/users'
import { fireInviteWebhook, getGhlLocationId } from '@/lib/ghl/inviteWebhook'

export const runtime = 'nodejs'

// Creates a local user record with a password the admin shares out-of-band
// (there is no email delivery yet). Shared logic lives in @/lib/auth/users.
export async function POST(request: NextRequest) {
  try {
    const auth = requireRole(request, ['Admin'])
    if (auth instanceof NextResponse) return auth

    const body = await request.json()
    const { email, full_name, role, password, clinic_id } = body as {
      email?: string; full_name?: string; role?: string; password?: string; clinic_id?: string
    }
    if (!role) return NextResponse.json({ error: 'Email and role are required' }, { status: 400 })

    const result = await createUser({ email: email || '', full_name, role, password, clinic_id: clinic_id || null })

    // Resolve the clinic name for the invite workflow, then fire it (non-fatal).
    let clinicName: string | null = null
    if (clinic_id) {
      const { rows } = await query<{ name: string }>(`SELECT name FROM clinics WHERE id = $1`, [clinic_id])
      clinicName = rows[0]?.name || null
    }
    const [first, ...rest] = (full_name || '').trim().split(/\s+/)
    await fireInviteWebhook({
      email: result.email,
      name: full_name || undefined,
      first_name: first || undefined,
      last_name: rest.join(' ') || undefined,
      role,
      password: result.password,
      clinic_id: clinic_id || null,
      clinic_name: clinicName,
      ghl_location_id: await getGhlLocationId(),
    }).catch(() => { /* non-fatal — user is still created */ })

    await query(
      `INSERT INTO audit_logs (user_id, action, resource_type, resource_id, new_value)
       VALUES ($1, 'USER_INVITED', 'user_profiles', $2, $3)`,
      [auth.id, result.userId, JSON.stringify({ email: result.email, role, password_generated: result.generated })]
    ).catch(() => {})

    return NextResponse.json({ success: true, email: result.email, password: result.password, generated: result.generated })
  } catch (err: unknown) {
    if (err instanceof CreateUserError) {
      return NextResponse.json({ error: err.message }, { status: err.status })
    }
    const message = err instanceof Error ? err.message : 'Invite failed'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
