import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/auth/middleware'
import { VIEW_MODE_COOKIE, isSuperAdmin } from '@/lib/clinics/context'

export const runtime = 'nodejs'

// POST /api/settings/view-mode { mode: 'clinic' | 'director' } — super-admin only
export async function POST(request: NextRequest) {
  const auth = requireRole(request, ['Admin'])
  if (auth instanceof NextResponse) return auth
  if (!isSuperAdmin(auth.email)) {
    return NextResponse.json({ error: 'Only the platform owner can switch to multi-clinic view.' }, { status: 403 })
  }

  const { mode } = await request.json() as { mode?: string }
  if (mode !== 'clinic' && mode !== 'director') {
    return NextResponse.json({ error: "mode must be 'clinic' or 'director'" }, { status: 400 })
  }

  const prod = process.env.NODE_ENV === 'production'
  const res = NextResponse.json({ success: true, mode })
  res.cookies.set(VIEW_MODE_COOKIE, mode, {
    httpOnly: true, secure: prod, sameSite: prod ? 'none' : 'lax', path: '/', maxAge: 60 * 60 * 24 * 365,
  })
  return res
}
