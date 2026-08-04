import 'server-only'
import { query } from '@/lib/db/pool'
import { getGHLClient } from '@/lib/ghl/getClient'

// GHL user (staff) directory cache — used to show a provider's NAME on
// appointments (instead of the raw assignedUserId) and to power the
// reassign-provider dropdown.

let usersEnsured: Promise<void> | null = null
export function ensureUsersCache(): Promise<void> {
  if (!usersEnsured) {
    usersEnsured = (async () => {
      await query(`
        CREATE TABLE IF NOT EXISTS ghl_users_cache (
          ghl_user_id TEXT PRIMARY KEY,
          name        TEXT,
          email       TEXT,
          updated_at  TIMESTAMPTZ DEFAULT NOW()
        )
      `)
    })().catch((e) => { usersEnsured = null; throw e })
  }
  return usersEnsured
}

let colEnsured: Promise<void> | null = null
// Store the raw assignedUserId + the owning location on appointments so provider
// names resolve and appointments can be scoped per location.
export function ensureProviderUserIdColumn(): Promise<void> {
  if (!colEnsured) {
    colEnsured = (async () => {
      await query(`ALTER TABLE ghl_appointments_cache ADD COLUMN IF NOT EXISTS provider_user_id TEXT`)
      await query(`ALTER TABLE ghl_appointments_cache ADD COLUMN IF NOT EXISTS clinic_id UUID`)
      await query(`CREATE INDEX IF NOT EXISTS ghl_appointments_clinic_idx ON ghl_appointments_cache (clinic_id)`)
      // Existing appointments came from the primary location's CRM — assign them
      // so they don't disappear once the calendar is scoped per location.
      await query(`UPDATE ghl_appointments_cache SET clinic_id = (SELECT id FROM clinics WHERE is_primary LIMIT 1) WHERE clinic_id IS NULL`).catch(() => {})
    })().catch((e) => { colEnsured = null; throw e })
  }
  return colEnsured
}

// Pull the GHL user directory into the cache.
export async function syncGhlUsers(): Promise<{ count: number }> {
  await ensureUsersCache()
  const ghl = await getGHLClient()
  const users = await ghl.getUsers()
  let count = 0
  for (const u of users) {
    if (!u.id) continue
    const name = u.name || [u.firstName, u.lastName].filter(Boolean).join(' ') || u.email || ''
    await query(
      `INSERT INTO ghl_users_cache (ghl_user_id, name, email, updated_at)
       VALUES ($1, $2, $3, NOW())
       ON CONFLICT (ghl_user_id) DO UPDATE SET name = EXCLUDED.name, email = EXCLUDED.email, updated_at = NOW()`,
      [String(u.id), name || null, u.email || null]
    )
    count++
  }
  return { count }
}

export interface StaffUser { id: string; name: string; email: string | null }

// The staff list for the reassign dropdown. Syncs from GHL if the cache is empty.
export async function listStaff(): Promise<StaffUser[]> {
  await ensureUsersCache()
  let { rows } = await query<{ ghl_user_id: string; name: string | null; email: string | null }>(
    `SELECT ghl_user_id, name, email FROM ghl_users_cache ORDER BY name NULLS LAST`
  )
  if (rows.length === 0) {
    try {
      await syncGhlUsers()
      rows = (await query<{ ghl_user_id: string; name: string | null; email: string | null }>(
        `SELECT ghl_user_id, name, email FROM ghl_users_cache ORDER BY name NULLS LAST`
      )).rows
    } catch { /* leave empty */ }
  }
  return rows.map((r) => ({ id: r.ghl_user_id, name: r.name || r.email || r.ghl_user_id, email: r.email }))
}
