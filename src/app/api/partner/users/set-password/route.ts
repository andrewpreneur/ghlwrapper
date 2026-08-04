import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/db/pool'
import { partnerKeyValid } from '@/lib/auth/partner'
import { hashPassword } from '@/lib/auth/password'
import { readJsonBody } from '@/lib/http/body'

export const runtime = 'nodejs'

// POST /api/partner/users/set-password
// Body: { email, password }  OR  { users: [{ email, password }, ...] } for bulk.
// Sets each user's login password (argon2, server-side) and revokes their
// existing sessions. Returns a per-email result. Admin/partner power — audited.
export async function POST(request: NextRequest) {
  if (!partnerKeyValid(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const { obj } = await readJsonBody(request)
    const items: { email?: unknown; password?: unknown }[] = Array.isArray(obj.users)
      ? (obj.users as { email?: unknown; password?: unknown }[])
      : [{ email: obj.email, password: obj.password }]

    const results: { email: string; ok: boolean; error?: string }[] = []
    for (const it of items) {
      const email = String(it.email ?? '').toLowerCase().trim()
      const password = String(it.password ?? '')
      if (!email) { results.push({ email, ok: false, error: 'email required' }); continue }
      if (password.length < 8) { results.push({ email, ok: false, error: 'password must be at least 8 characters' }); continue }

      const hash = await hashPassword(password)
      const { rowCount } = await query(`UPDATE users SET password_hash = $1 WHERE LOWER(email) = $2`, [hash, email])
      if (!rowCount) { results.push({ email, ok: false, error: 'user not found' }); continue }

      await query(
        `UPDATE refresh_tokens SET revoked_at = NOW()
          WHERE user_id IN (SELECT id FROM users WHERE LOWER(email) = $1) AND revoked_at IS NULL`,
        [email]
      ).catch(() => {})
      await query(
        `INSERT INTO audit_logs (user_id, action, resource_type, new_value)
         VALUES (NULL, 'PARTNER_PASSWORD_SET', 'users', $1)`,
        [JSON.stringify({ email, via: 'partner_api' })]
      ).catch(() => {})
      results.push({ email, ok: true })
    }

    return NextResponse.json({ updated: results.filter((r) => r.ok).length, total: results.length, results })
  } catch (err: unknown) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 })
  }
}
