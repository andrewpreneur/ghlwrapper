import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/db/pool'
import { verifyPassword } from '@/lib/auth/password'
import { verifyTotp, totpRequiredForRole, mfaEnabled } from '@/lib/auth/totp'
import { establishSession } from '@/lib/auth/session'

export const runtime = 'nodejs'

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { email, password, totp_code } = body as {
      email?: string
      password?: string
      totp_code?: string
    }

    if (!email || !password) {
      return NextResponse.json({ error: 'email and password are required' }, { status: 400 })
    }

    const { rows } = await query<{
      id: string
      email: string
      role: string
      password_hash: string
      totp_secret: string | null
      totp_enabled: boolean
      is_active: boolean | null
    }>(
      `SELECT u.id, u.email, u.role, u.password_hash, u.totp_secret, u.totp_enabled,
              p.is_active
         FROM users u
         LEFT JOIN user_profiles p ON p.id = u.id
        WHERE u.email = $1 LIMIT 1`,
      [email.toLowerCase()]
    )

    const user = rows[0]
    // Constant-ish failure path — same message whether user exists or not.
    if (!user || !(await verifyPassword(user.password_hash, password))) {
      return NextResponse.json({ error: 'Invalid email or password' }, { status: 401 })
    }

    // Deactivated accounts cannot sign in (is_active === false; null/undefined = allowed).
    if (user.is_active === false) {
      return NextResponse.json({ error: 'This account has been deactivated. Contact an administrator.' }, { status: 403 })
    }

    // TOTP enforcement for Admin/Provider (and any user who has enabled it),
    // unless the master MFA switch is off (REQUIRE_MFA=false, testing only).
    const mustUseTotp = mfaEnabled() && (user.totp_enabled || totpRequiredForRole(user.role))
    if (mustUseTotp) {
      if (!user.totp_secret) {
        return NextResponse.json(
          { error: 'TOTP setup required for this role. Contact an administrator.', totp_required: true },
          { status: 403 }
        )
      }
      if (!totp_code) {
        return NextResponse.json(
          { error: 'Two-factor code required', totp_required: true },
          { status: 401 }
        )
      }
      if (!verifyTotp(user.totp_secret, totp_code)) {
        return NextResponse.json({ error: 'Invalid two-factor code', totp_required: true }, { status: 401 })
      }
      // First successful TOTP login enables it permanently.
      if (!user.totp_enabled) {
        await query('UPDATE users SET totp_enabled = TRUE WHERE id = $1', [user.id])
      }
    }

    await query('UPDATE users SET last_login = NOW() WHERE id = $1', [user.id])

    const response = NextResponse.json({
      user: { id: user.id, email: user.email, role: user.role },
    })
    await establishSession(response, { id: user.id, email: user.email, role: user.role })
    return response
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Login failed'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
