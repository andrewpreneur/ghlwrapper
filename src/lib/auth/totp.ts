import 'server-only'
import { authenticator } from 'otplib'

// ============================================================
// TOTP (RFC 6238) — required for Admin and Provider roles.
// Uses otplib. Secrets are base32 strings stored on users.totp_secret.
// ============================================================

const ISSUER = 'Simply SaaS'

export const TOTP_REQUIRED_ROLES = ['Admin', 'Provider']

/**
 * Master MFA switch. Enabled by default; set REQUIRE_MFA=false to turn two-factor
 * off entirely (testing only — email + password alone will be accepted).
 */
export function mfaEnabled(): boolean {
  return (process.env.REQUIRE_MFA ?? 'true').toLowerCase() !== 'false'
}

export function totpRequiredForRole(role: string | null | undefined): boolean {
  if (!mfaEnabled()) return false
  return !!role && TOTP_REQUIRED_ROLES.includes(role)
}

/** Generate a new base32 TOTP secret. */
export function generateTotpSecret(): string {
  return authenticator.generateSecret()
}

/** Build the otpauth:// URI used to render a QR code in an authenticator app. */
export function buildTotpUri(secret: string, accountEmail: string): string {
  return authenticator.keyuri(accountEmail, ISSUER, secret)
}

/** Verify a 6-digit TOTP code against the user's secret. */
export function verifyTotp(secret: string, code: string): boolean {
  if (!secret || !code) return false
  try {
    return authenticator.verify({ token: code.trim(), secret })
  } catch {
    return false
  }
}
