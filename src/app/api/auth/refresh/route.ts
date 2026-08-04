import { NextRequest, NextResponse } from 'next/server'
import { REFRESH_COOKIE } from '@/lib/auth/middleware'
import { consumeRefreshToken, revokeRefreshToken, establishSession, clearSession } from '@/lib/auth/session'

export const runtime = 'nodejs'

export async function POST(request: NextRequest) {
  try {
    const raw = request.cookies.get(REFRESH_COOKIE)?.value
    if (!raw) {
      return NextResponse.json({ error: 'No refresh token' }, { status: 401 })
    }

    const user = await consumeRefreshToken(raw)
    if (!user) {
      const res = NextResponse.json({ error: 'Invalid or expired refresh token' }, { status: 401 })
      return clearSession(res)
    }

    // Rotate: revoke the old refresh token and issue a brand-new pair.
    await revokeRefreshToken(raw)

    const response = NextResponse.json({
      user: { id: user.id, email: user.email, role: user.role },
    })
    await establishSession(response, user)
    return response
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Refresh failed'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
