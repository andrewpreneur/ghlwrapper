import 'server-only'
import { NextResponse, type NextRequest } from 'next/server'
import { cookies } from 'next/headers'
import { verifyAccessToken, type JwtPayload } from './jwt'

// ============================================================
// JWT auth middleware for Next.js App Router route handlers and
// server components.
//
// - Access token lives in the httpOnly cookie `ss_token`.
// - Refresh token lives in the httpOnly cookie `ss_refresh`.
// ============================================================

export const ACCESS_COOKIE = 'ss_token'
export const REFRESH_COOKIE = 'ss_refresh'

export interface AuthUser {
  id: string
  email: string
  role: string
}

function payloadToUser(p: JwtPayload): AuthUser {
  return { id: p.sub, email: p.email, role: p.role }
}

/** Extract + verify the current user from a route-handler request. */
export function getAuthUser(request: NextRequest): AuthUser | null {
  const token = request.cookies.get(ACCESS_COOKIE)?.value
  if (!token) return null
  const payload = verifyAccessToken(token)
  return payload ? payloadToUser(payload) : null
}

/** Extract + verify the current user from server-component cookies(). */
export async function getAuthUserFromCookies(): Promise<AuthUser | null> {
  const store = await cookies()
  const token = store.get(ACCESS_COOKIE)?.value
  if (!token) return null
  const payload = verifyAccessToken(token)
  return payload ? payloadToUser(payload) : null
}

/**
 * Require an authenticated user. Returns the user, or a 401 NextResponse.
 * Usage:
 *   const auth = requireAuth(request)
 *   if (auth instanceof NextResponse) return auth
 *   // auth is AuthUser here
 */
export function requireAuth(request: NextRequest): AuthUser | NextResponse {
  const user = getAuthUser(request)
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  return user
}

/**
 * Require an authenticated user with one of the allowed roles.
 * Returns the user, a 401 (missing/invalid token), or a 403 (wrong role).
 */
export function requireRole(
  request: NextRequest,
  roles: string[]
): AuthUser | NextResponse {
  const user = getAuthUser(request)
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  if (!roles.includes(user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }
  return user
}

/**
 * Lightweight presence check used by the edge proxy. Does NOT cryptographically
 * verify the token (full verification happens in Node-runtime handlers); it only
 * checks the cookie exists so unauthenticated users are redirected to /login.
 */
export function hasSessionCookie(request: NextRequest): boolean {
  return !!request.cookies.get(ACCESS_COOKIE)?.value
}
