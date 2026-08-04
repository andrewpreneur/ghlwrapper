import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/db/pool'
import { hashPassword } from '@/lib/auth/password'
import { consumeResetToken } from '@/lib/auth/passwordReset'

export const runtime = 'nodejs'

// POST /api/auth/reset { token, password }
// Verify a reset token and set the new password (argon2). Revokes existing
// sessions so the new password takes effect immediately.
export async function POST(request: NextRequest) {
  try {
    const { token, password } = await request.json() as { token?: string; password?: string }
    if (!token) return NextResponse.json({ error: 'Missing reset token' }, { status: 400 })
    if (!password || String(password).length < 8) {
      return NextResponse.json({ error: 'Password must be at least 8 characters' }, { status: 400 })
    }

    const userId = await consumeResetToken(String(token))
    if (!userId) {
      return NextResponse.json({ error: 'This reset link is invalid or has expired. Request a new one.' }, { status: 400 })
    }

    const hash = await hashPassword(String(password))
    await query(`UPDATE users SET password_hash = $1 WHERE id = $2`, [hash, userId])
    await query(`UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`, [userId]).catch(() => {})
    await query(
      `INSERT INTO audit_logs (user_id, action, resource_type, resource_id)
       VALUES ($1, 'PASSWORD_RESET_COMPLETED', 'users', $1)`,
      [userId]
    ).catch(() => {})

    return NextResponse.json({ success: true })
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 })
  }
}
