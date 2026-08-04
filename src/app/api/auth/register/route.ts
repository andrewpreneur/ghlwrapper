import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/db/pool'
import { hashPassword } from '@/lib/auth/password'
import { generateTotpSecret, buildTotpUri, totpRequiredForRole } from '@/lib/auth/totp'

export const runtime = 'nodejs'

const VALID_ROLES = ['Admin', 'Provider', 'Staff']

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { email, password, full_name, role } = body as {
      email?: string
      password?: string
      full_name?: string
      role?: string
    }

    if (!email || !password) {
      return NextResponse.json({ error: 'email and password are required' }, { status: 400 })
    }
    const finalRole = role && VALID_ROLES.includes(role) ? role : 'Staff'

    // Reject duplicate email
    const { rows: existing } = await query('SELECT id FROM users WHERE email = $1', [email.toLowerCase()])
    if (existing.length > 0) {
      return NextResponse.json({ error: 'A user with this email already exists' }, { status: 409 })
    }

    const password_hash = await hashPassword(password)

    // Admin/Provider must use TOTP — generate a secret now (enabled on first verified login).
    const needsTotp = totpRequiredForRole(finalRole)
    const totpSecret = needsTotp ? generateTotpSecret() : null

    const { rows } = await query<{
      id: string
      email: string
      role: string
      full_name: string | null
    }>(
      `INSERT INTO users (email, password_hash, role, full_name, totp_secret, totp_enabled)
       VALUES ($1, $2, $3, $4, $5, FALSE)
       RETURNING id, email, role, full_name`,
      [email.toLowerCase(), password_hash, finalRole, full_name || null, totpSecret]
    )
    const user = rows[0]

    // Keep user_profiles in sync (the app reads role/name from there).
    await query(
      `INSERT INTO user_profiles (id, email, full_name, role)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (id) DO UPDATE
         SET email = EXCLUDED.email,
             full_name = EXCLUDED.full_name,
             role = EXCLUDED.role,
             updated_at = NOW()`,
      [user.id, user.email, user.full_name, user.role]
    )

    return NextResponse.json({
      user: { id: user.id, email: user.email, role: user.role, full_name: user.full_name },
      // Returned ONLY at registration so an authenticator app can be enrolled.
      totp: needsTotp && totpSecret
        ? { secret: totpSecret, otpauth_url: buildTotpUri(totpSecret, user.email) }
        : null,
    }, { status: 201 })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Registration failed'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
