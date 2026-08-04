import 'server-only'
import crypto from 'crypto'
import { query } from '@/lib/db/pool'

const RESET_TTL_MS = 60 * 60 * 1000 // 1 hour

let ensured = false
async function ensureTable() {
  if (ensured) return
  await query(`CREATE TABLE IF NOT EXISTS password_reset_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL,
    token_hash TEXT NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
  )`)
  await query(`CREATE INDEX IF NOT EXISTS idx_prt_hash ON password_reset_tokens(token_hash)`).catch(() => {})
  ensured = true
}

const hashToken = (t: string) => crypto.createHash('sha256').update(t).digest('hex')

// Create a single-use, 1-hour reset token for a user. Returns the raw token
// (only the hash is stored). Any prior unused tokens are invalidated.
export async function createResetToken(userId: string): Promise<string> {
  await ensureTable()
  const token = crypto.randomBytes(32).toString('hex')
  await query(`UPDATE password_reset_tokens SET used_at = NOW() WHERE user_id = $1 AND used_at IS NULL`, [userId]).catch(() => {})
  await query(
    `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)`,
    [userId, hashToken(token), new Date(Date.now() + RESET_TTL_MS).toISOString()]
  )
  return token
}

// Validate + consume a reset token. Returns the user_id if valid (unused,
// unexpired), else null. Marks it used so it can't be replayed.
export async function consumeResetToken(token: string): Promise<string | null> {
  if (!token) return null
  await ensureTable()
  const { rows } = await query<{ id: string; user_id: string }>(
    `SELECT id, user_id FROM password_reset_tokens
      WHERE token_hash = $1 AND used_at IS NULL AND expires_at > NOW() LIMIT 1`,
    [hashToken(token)]
  )
  if (rows.length === 0) return null
  await query(`UPDATE password_reset_tokens SET used_at = NOW() WHERE id = $1`, [rows[0].id])
  return rows[0].user_id
}
