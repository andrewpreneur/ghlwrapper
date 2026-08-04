import 'server-only'
import { NextRequest } from 'next/server'
import crypto from 'crypto'

// Shared auth for the external partner/provisioning API (/api/partner/*).
// These endpoints are called server-to-server, authenticated by a static key
// (PARTNER_API_KEY) sent as the `x-api-key` header — never by a session cookie.
export function partnerKeyValid(request: NextRequest): boolean {
  const provided = request.headers.get('x-api-key') || ''
  const expected = process.env.PARTNER_API_KEY || ''
  if (!expected || !provided) return false
  // Constant-time comparison to avoid leaking the key via timing.
  const a = Buffer.from(provided)
  const b = Buffer.from(expected)
  if (a.length !== b.length) return false
  return crypto.timingSafeEqual(a, b)
}
