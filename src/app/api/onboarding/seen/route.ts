import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/db/pool'
import { requireAuth } from '@/lib/auth/middleware'

export const runtime = 'nodejs'

// Tracks whether a user has already seen the first-run walkthrough from a given
// device — keyed by (user_id, client IP) per the "first time on their device,
// judged by IP" requirement. Stored in the existing audit_logs table (dedicated
// ip_address column) so it needs no new table/migration.
const ACTION = 'ONBOARDING_COMPLETED'

function clientIp(request: NextRequest): string {
  const xff = request.headers.get('x-forwarded-for') || ''
  const first = xff.split(',')[0]?.trim()
  return first || request.headers.get('x-real-ip') || 'unknown'
}

// GET → { seen } : has this user completed the walkthrough from this IP?
export async function GET(request: NextRequest) {
  const auth = requireAuth(request)
  if (auth instanceof NextResponse) return auth
  try {
    const ip = clientIp(request)
    const { rows } = await query(
      `SELECT 1 FROM audit_logs WHERE user_id = $1 AND action = $2 AND ip_address = $3 LIMIT 1`,
      [auth.id, ACTION, ip]
    )
    return NextResponse.json({ seen: rows.length > 0 })
  } catch {
    // Fail open (don't block the app) — treat as already seen so we don't loop.
    return NextResponse.json({ seen: true })
  }
}

// POST → record that this user finished the walkthrough from this IP.
export async function POST(request: NextRequest) {
  const auth = requireAuth(request)
  if (auth instanceof NextResponse) return auth
  try {
    const ip = clientIp(request)
    // Avoid duplicate markers for the same (user, ip).
    const { rows } = await query(
      `SELECT 1 FROM audit_logs WHERE user_id = $1 AND action = $2 AND ip_address = $3 LIMIT 1`,
      [auth.id, ACTION, ip]
    )
    if (rows.length === 0) {
      await query(
        `INSERT INTO audit_logs (user_id, action, resource_type, ip_address)
         VALUES ($1, $2, 'onboarding', $3)`,
        [auth.id, ACTION, ip]
      )
    }
    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ ok: false })
  }
}
