import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/db/pool'
import { requireRole } from '@/lib/auth/middleware'
import { ROLES } from '@/lib/auth/permissions'
import { hashPassword } from '@/lib/auth/password'
import { updateUserFields, ProfileError } from '@/lib/auth/profile'

export const runtime = 'nodejs'

// PATCH /api/users/:id { role?, is_active?, password?, full_name?, email?, phone? }
// Admin manages a user's access, info, and password.
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = requireRole(request, ['Admin'])
  if (auth instanceof NextResponse) return auth
  const { id } = await params
  const { role, is_active, password, full_name, email, phone, clinic_id } = await request.json() as {
    role?: string; is_active?: boolean; password?: string
    full_name?: string; email?: string; phone?: string; clinic_id?: string | null
  }

  if (role !== undefined && !ROLES.includes(role as typeof ROLES[number])) {
    return NextResponse.json({ error: 'Invalid role' }, { status: 400 })
  }

  // ── Home location (clinic) assignment → user_profiles.practice_id ─────────
  if (clinic_id !== undefined) {
    if (clinic_id) {
      const { rows: cr } = await query(`SELECT id FROM clinics WHERE id = $1`, [clinic_id])
      if (cr.length === 0) return NextResponse.json({ error: 'clinic_id not found' }, { status: 404 })
    }
    await query(`UPDATE user_profiles SET practice_id = $1, updated_at = NOW() WHERE id = $2`, [clinic_id || null, id])
    // Force a fresh login so they land in the new location's context.
    await query(`UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`, [id]).catch(() => {})
    await query(
      `INSERT INTO audit_logs (user_id, action, resource_type, resource_id, new_value)
       VALUES ($1, 'USER_CLINIC_ASSIGNED', 'user_profiles', $2, $3)`,
      [auth.id, id, JSON.stringify({ clinic_id: clinic_id || null })]
    ).catch(() => {})
  }

  // ── Editable info (name / email / phone) via shared helper ────────────────
  if (full_name !== undefined || email !== undefined || phone !== undefined) {
    try {
      await updateUserFields(id, { full_name, email, phone })
    } catch (e) {
      if (e instanceof ProfileError) return NextResponse.json({ error: e.message }, { status: e.status })
      return NextResponse.json({ error: (e as Error).message }, { status: 500 })
    }
  }
  if (id === auth.id && role && role !== 'Admin') {
    return NextResponse.json({ error: 'You cannot remove your own Admin role.' }, { status: 400 })
  }
  if (id === auth.id && is_active === false) {
    return NextResponse.json({ error: 'You cannot deactivate your own account.' }, { status: 400 })
  }

  // ── Password change (updates the auth `users` table) ──────────────────────
  if (password !== undefined) {
    if (String(password).length < 8) {
      return NextResponse.json({ error: 'Password must be at least 8 characters' }, { status: 400 })
    }
    const password_hash = await hashPassword(String(password))
    const { rowCount } = await query(`UPDATE users SET password_hash = $1 WHERE id = $2`, [password_hash, id])
    if (!rowCount) return NextResponse.json({ error: 'User not found' }, { status: 404 })
    // Force re-login everywhere by revoking refresh tokens.
    await query(`UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`, [id]).catch(() => {})
    await query(
      `INSERT INTO audit_logs (user_id, action, resource_type, resource_id, new_value)
       VALUES ($1, 'USER_PASSWORD_RESET', 'users', $2, $3)`,
      [auth.id, id, JSON.stringify({ by_admin: true })]
    ).catch(() => {})
    // If password was the only field, return now.
    if (role === undefined && is_active === undefined) {
      return NextResponse.json({ success: true })
    }
  }

  const sets: string[] = []; const vals: unknown[] = []; let i = 1
  if (role !== undefined) { sets.push(`role = $${i++}`); vals.push(role) }
  if (is_active !== undefined) { sets.push(`is_active = $${i++}`); vals.push(is_active) }
  if (sets.length === 0) {
    // Only name/email/phone/clinic were changed (already applied above) — fine.
    if (full_name !== undefined || email !== undefined || phone !== undefined || clinic_id !== undefined) {
      return NextResponse.json({ success: true })
    }
    return NextResponse.json({ error: 'Nothing to update' }, { status: 400 })
  }
  sets.push('updated_at = NOW()'); vals.push(id)

  // Keep the auth users table and the profile in sync for role.
  const { rows } = await query(`UPDATE user_profiles SET ${sets.join(', ')} WHERE id = $${i} RETURNING *`, vals)
  if (role !== undefined) { await query(`UPDATE users SET role = $1 WHERE id = $2`, [role, id]).catch(() => {}) }
  if (rows.length === 0) return NextResponse.json({ error: 'User not found' }, { status: 404 })

  // Deactivating a user also revokes their sessions so access ends immediately.
  if (is_active === false) {
    await query(`UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`, [id]).catch(() => {})
  }

  await query(
    `INSERT INTO audit_logs (user_id, action, resource_type, resource_id, new_value)
     VALUES ($1, 'USER_ROLE_CHANGED', 'user_profiles', $2, $3)`,
    [auth.id, id, JSON.stringify({ role, is_active })]
  ).catch(() => {})

  return NextResponse.json({ user: rows[0] })
}

// DELETE /api/users/:id — remove a user. Implemented as a soft-deactivate:
// the account is marked inactive (blocked at login) and its sessions revoked,
// preserving the audit trail and any signed notes that reference this provider.
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = requireRole(request, ['Admin'])
  if (auth instanceof NextResponse) return auth
  const { id } = await params

  if (id === auth.id) {
    return NextResponse.json({ error: 'You cannot remove your own account.' }, { status: 400 })
  }

  const { rows } = await query(
    `UPDATE user_profiles SET is_active = FALSE, updated_at = NOW() WHERE id = $1 RETURNING id`,
    [id]
  )
  if (rows.length === 0) return NextResponse.json({ error: 'User not found' }, { status: 404 })

  await query(`UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`, [id]).catch(() => {})
  await query(
    `INSERT INTO audit_logs (user_id, action, resource_type, resource_id, new_value)
     VALUES ($1, 'USER_DEACTIVATED', 'user_profiles', $2, $3)`,
    [auth.id, id, JSON.stringify({ deactivated: true })]
  ).catch(() => {})

  return NextResponse.json({ success: true })
}
