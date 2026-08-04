import { NextRequest, NextResponse } from 'next/server'
import { REFRESH_COOKIE } from '@/lib/auth/middleware'
import { revokeRefreshToken, clearSession } from '@/lib/auth/session'

export const runtime = 'nodejs'

export async function POST(request: NextRequest) {
  try {
    const raw = request.cookies.get(REFRESH_COOKIE)?.value
    if (raw) {
      try {
        await revokeRefreshToken(raw)
      } catch {
        /* non-fatal — still clear cookies */
      }
    }
    const response = NextResponse.json({ success: true })
    return clearSession(response)
  } catch {
    const response = NextResponse.json({ success: true })
    return clearSession(response)
  }
}
