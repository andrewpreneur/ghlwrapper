import 'server-only'
import { query } from '@/lib/db/pool'

export interface ProfileFields {
  full_name?: string | null
  email?: string | null
  phone?: string | null
}

export class ProfileError extends Error {
  status: number
  constructor(message: string, status = 400) { super(message); this.status = status }
}

// Update a user's own editable info (name / email / phone). Keeps the auth
// `users` table in sync for email + name. Used by self-serve /api/profile and
// by admins via /api/users/[id]. Enforces email uniqueness.
export async function updateUserFields(userId: string, fields: ProfileFields) {
  const sets: string[] = []
  const vals: unknown[] = []
  let i = 1
  let newEmail: string | undefined
  let newName: string | null | undefined

  if (fields.email !== undefined) {
    newEmail = String(fields.email).toLowerCase().trim()
    if (!newEmail) throw new ProfileError('Email cannot be empty')
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(newEmail)) throw new ProfileError('Enter a valid email')
    const { rows } = await query<{ id: string }>(`SELECT id FROM users WHERE LOWER(email) = $1 AND id <> $2 LIMIT 1`, [newEmail, userId])
    if (rows.length) throw new ProfileError('That email is already in use', 409)
    sets.push(`email = $${i++}`); vals.push(newEmail)
  }
  if (fields.full_name !== undefined) {
    newName = String(fields.full_name).trim() || null
    sets.push(`full_name = $${i++}`); vals.push(newName)
  }
  if (fields.phone !== undefined) {
    sets.push(`phone = $${i++}`); vals.push(String(fields.phone).trim() || null)
  }
  if (sets.length === 0) throw new ProfileError('Nothing to update')

  sets.push('updated_at = NOW()')
  vals.push(userId)
  const { rows } = await query(
    `UPDATE user_profiles SET ${sets.join(', ')} WHERE id = $${i}
     RETURNING id, email, full_name, phone, role`,
    vals
  )
  if (rows.length === 0) throw new ProfileError('User not found', 404)

  // Mirror onto the auth users table (login uses users.email).
  if (newEmail !== undefined) await query(`UPDATE users SET email = $1 WHERE id = $2`, [newEmail, userId]).catch(() => {})
  if (newName !== undefined) await query(`UPDATE users SET full_name = $1 WHERE id = $2`, [newName, userId]).catch(() => {})

  return rows[0]
}
