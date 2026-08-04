import 'server-only'
import { NextResponse } from 'next/server'
import { query } from '@/lib/db/pool'
import {
  issueAccessToken,
  issueRefreshToken,
  hashRefreshToken,
  ACCESS_TOKEN_MAX_AGE,
  REFRESH_TTL_MS,
  type JwtPayload,
} from './jwt'
import { ACCESS_COOKIE, REFRESH_COOKIE, type AuthUser } from './middleware'

// ============================================================
// Session helpers: mint tokens, set/clear httpOnly cookies,
// and manage the refresh_tokens table.
// ============================================================

const isProd = process.env.NODE_ENV === 'production'

// In production we serve over HTTPS and may be embedded in a cross-site iframe
// (e.g. inside GHL). Cross-site iframes only send cookies marked
// `SameSite=None; Secure`, so use that in prod. Locally (HTTP) fall back to
// `Lax` (browsers reject `Secure` cookies over http://localhost).
function baseCookieOpts() {
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: (isProd ? 'none' : 'lax') as 'none' | 'lax',
    path: '/',
  }
}

/**
 * Issue a fresh access token + rotating refresh token for a user, persist the
 * refresh token hash, and write both as httpOnly cookies on `response`.
 */
export async function establishSession(
  response: NextResponse,
  user: AuthUser
): Promise<NextResponse> {
  const payload: JwtPayload = { sub: user.id, email: user.email, role: user.role }
  const accessToken = issueAccessToken(payload)
  const { raw, hash, expiresAt } = issueRefreshToken()

  await query(
    `INSERT INTO refresh_tokens (user_id, token_hash, expires_at)
     VALUES ($1, $2, $3)`,
    [user.id, hash, expiresAt.toISOString()]
  )

  response.cookies.set(ACCESS_COOKIE, accessToken, {
    ...baseCookieOpts(),
    maxAge: ACCESS_TOKEN_MAX_AGE,
  })
  response.cookies.set(REFRESH_COOKIE, raw, {
    ...baseCookieOpts(),
    maxAge: Math.floor(REFRESH_TTL_MS / 1000),
  })

  return response
}

/** Clear auth cookies on `response`. */
export function clearSession(response: NextResponse): NextResponse {
  response.cookies.set(ACCESS_COOKIE, '', { ...baseCookieOpts(), maxAge: 0 })
  response.cookies.set(REFRESH_COOKIE, '', { ...baseCookieOpts(), maxAge: 0 })
  return response
}

/** Revoke a single refresh token (by raw value) — used on logout. */
export async function revokeRefreshToken(raw: string): Promise<void> {
  const hash = hashRefreshToken(raw)
  await query(
    `UPDATE refresh_tokens SET revoked_at = NOW()
     WHERE token_hash = $1 AND revoked_at IS NULL`,
    [hash]
  )
}

/**
 * Validate a refresh token (by raw value). Returns the associated user if the
 * token exists, is not revoked, and has not expired; otherwise null.
 */
export async function consumeRefreshToken(raw: string): Promise<AuthUser | null> {
  const hash = hashRefreshToken(raw)
  const { rows } = await query<{
    id: string
    user_id: string
    email: string
    role: string
  }>(
    `SELECT rt.id, rt.user_id, u.email, u.role
       FROM refresh_tokens rt
       JOIN users u ON u.id = rt.user_id
      WHERE rt.token_hash = $1
        AND rt.revoked_at IS NULL
        AND rt.expires_at > NOW()
      LIMIT 1`,
    [hash]
  )
  if (rows.length === 0) return null
  const row = rows[0]
  return { id: row.user_id, email: row.email, role: row.role }
}
