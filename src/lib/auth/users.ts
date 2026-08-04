import 'server-only'
import crypto from 'crypto'
import { query } from '@/lib/db/pool'
import { hashPassword } from '@/lib/auth/password'
import { generateTotpSecret, totpRequiredForRole } from '@/lib/auth/totp'
import { ROLES } from '@/lib/auth/permissions'

export interface CreateUserInput {
  email: string
  password?: string | null
  full_name?: string | null
  role?: string
  clinic_id?: string | null // user's home location → user_profiles.practice_id
  clinic_name?: string | null // alternative to clinic_id — resolved to an id by name
}

export interface CreateUserResult {
  userId: string
  email: string
  password: string
  generated: boolean
}

export class CreateUserError extends Error {
  status: number
  constructor(message: string, status = 400) { super(message); this.status = status }
}

// Single source of truth for creating a login. Used by the in-app invite screen
// and the partner provisioning API so both behave identically.
export async function createUser(input: CreateUserInput): Promise<CreateUserResult> {
  const email = (input.email || '').toLowerCase().trim()
  const role = input.role || 'Staff'

  if (!email) throw new CreateUserError('email is required')
  if (!ROLES.includes(role as typeof ROLES[number])) {
    throw new CreateUserError(`role must be one of: ${ROLES.join(', ')}`)
  }
  if (input.password && String(input.password).length < 8) {
    throw new CreateUserError('Password must be at least 8 characters')
  }

  // Resolve the home location: prefer an explicit clinic_id, else look up by name.
  let clinicId: string | null = input.clinic_id || null
  if (clinicId) {
    const { rows } = await query(`SELECT id FROM clinics WHERE id = $1`, [clinicId])
    if (rows.length === 0) throw new CreateUserError('clinic_id not found', 404)
  } else if (input.clinic_name && String(input.clinic_name).trim()) {
    const { rows } = await query<{ id: string }>(
      `SELECT id FROM clinics WHERE LOWER(name) = LOWER($1) LIMIT 1`,
      [String(input.clinic_name).trim()]
    )
    if (rows.length === 0) throw new CreateUserError(`clinic_name "${input.clinic_name}" not found`, 404)
    clinicId = rows[0].id
  }

  const { rows: existing } = await query('SELECT id FROM users WHERE email = $1', [email])
  if (existing.length > 0) throw new CreateUserError('A user with this email already exists', 409)

  const generated = !input.password
  const finalPassword = input.password || crypto.randomBytes(9).toString('base64url')
  const password_hash = await hashPassword(finalPassword)
  const totpSecret = totpRequiredForRole(role) ? generateTotpSecret() : null

  const { rows } = await query<{ id: string }>(
    `INSERT INTO users (email, password_hash, role, full_name, totp_secret, totp_enabled)
     VALUES ($1, $2, $3, $4, $5, FALSE) RETURNING id`,
    [email, password_hash, role, input.full_name || null, totpSecret]
  )
  const userId = rows[0].id

  await query(
    `INSERT INTO user_profiles (id, email, full_name, role, practice_id, is_active)
     VALUES ($1, $2, $3, $4, $5, TRUE)
     ON CONFLICT (id) DO UPDATE
       SET email = EXCLUDED.email, full_name = EXCLUDED.full_name, role = EXCLUDED.role,
           practice_id = EXCLUDED.practice_id, updated_at = NOW()`,
    [userId, email, input.full_name || null, role, clinicId]
  )

  return { userId, email, password: finalPassword, generated }
}
