import 'server-only'
import jwt from 'jsonwebtoken'
import crypto from 'crypto'

// ============================================================
// JWT access tokens + opaque refresh tokens
//
// Access token: HS256 signed with JWT_SECRET, 15-minute expiry.
// Refresh token: random 32-byte hex (opaque), 7-day expiry, stored
//   ONLY as a SHA-256 hash in the refresh_tokens table.
// ============================================================

const ACCESS_TTL_SECONDS = 15 * 60 // 15 minutes
export const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000 // 7 days

export interface JwtPayload {
  sub: string // user id
  email: string
  role: string
}

function secret(): string {
  const s = process.env.JWT_SECRET
  if (!s) throw new Error('JWT_SECRET is not set')
  return s
}

export function issueAccessToken(payload: JwtPayload): string {
  return jwt.sign(payload, secret(), {
    algorithm: 'HS256',
    expiresIn: ACCESS_TTL_SECONDS,
  })
}

export function verifyAccessToken(token: string): JwtPayload | null {
  try {
    const decoded = jwt.verify(token, secret(), { algorithms: ['HS256'] })
    if (typeof decoded === 'string') return null
    const d = decoded as jwt.JwtPayload
    if (!d.sub || !d.email || !d.role) return null
    return { sub: String(d.sub), email: String(d.email), role: String(d.role) }
  } catch {
    return null
  }
}

/** Generate a new opaque refresh token (raw value) + its storage hash + expiry. */
export function issueRefreshToken(): {
  raw: string
  hash: string
  expiresAt: Date
} {
  const raw = crypto.randomBytes(32).toString('hex')
  return {
    raw,
    hash: hashRefreshToken(raw),
    expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
  }
}

/** SHA-256 of a refresh token, used for safe storage + lookup. */
export function hashRefreshToken(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex')
}

export const ACCESS_TOKEN_MAX_AGE = ACCESS_TTL_SECONDS
