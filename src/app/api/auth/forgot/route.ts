import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/db/pool'
import { createResetToken } from '@/lib/auth/passwordReset'

export const runtime = 'nodejs'

// The GHL workflow that emails the reset link. Overridable via Render env.
const WEBHOOK =
  process.env.GHL_PASSWORD_RESET_WEBHOOK_URL ||
  'https://services.leadconnectorhq.com/hooks/VKlUMf4y6woZA58eR1bV/webhook-trigger/e34f38e8-56b3-4002-b7cf-3a64a12d4927'

// POST /api/auth/forgot { email }
// If the email belongs to a user, generate a reset link and hand it to the CRM
// workflow to email. Always returns success so it can't be used to probe which
// emails exist.
export async function POST(request: NextRequest) {
  try {
    const { email } = await request.json() as { email?: string }
    const e = String(email || '').toLowerCase().trim()
    if (!e) return NextResponse.json({ error: 'Enter your email' }, { status: 400 })

    const { rows } = await query<{ id: string; email: string; full_name: string | null }>(
      `SELECT id, email, full_name FROM users WHERE LOWER(email) = $1 LIMIT 1`,
      [e]
    )

    if (rows[0]) {
      const token = await createResetToken(rows[0].id)
      // Always use the customer-facing custom domain (NEXT_PUBLIC_APP_URL points
      // at the Render domain). Overridable via APP_PUBLIC_URL if it ever changes.
      const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'
      const resetLink = `${appUrl}/reset?token=${token}`

      if (WEBHOOK) {
        await fetch(WEBHOOK, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: rows[0].email,
            reset_link: resetLink,
            first_name: (rows[0].full_name || '').trim().split(/\s+/)[0] || undefined,
            source: 'password_reset',
          }),
        }).catch(() => { /* non-fatal — token still valid if they retry */ })
      } else {
        console.warn('[forgot] GHL_PASSWORD_RESET_WEBHOOK_URL not set — reset link generated but not delivered')
      }

      await query(
        `INSERT INTO audit_logs (user_id, action, resource_type, resource_id)
         VALUES ($1, 'PASSWORD_RESET_REQUESTED', 'users', $1)`,
        [rows[0].id]
      ).catch(() => {})
    }

    return NextResponse.json({ success: true })
  } catch {
    // Fail closed as success to avoid leaking whether the email exists.
    return NextResponse.json({ success: true })
  }
}
