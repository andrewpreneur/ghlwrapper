import 'server-only'
import { cookies } from 'next/headers'
import { query } from '@/lib/db/pool'
import { getAuthUserFromCookies } from '@/lib/auth/middleware'

// ============================================================
// Clinic context — drives "Clinic View" vs "Director View".
//
// - Clinic View (default, all roles): the app behaves as a single
//   clinic. The primary clinic's name shows in the sidebar.
// - Director View (Admin only): a clinic switcher replaces the name;
//   selecting a clinic scopes data (e.g. contacts) to that clinic.
//
// State is stored in cookies so server components can read it during SSR.
// ============================================================

export const VIEW_MODE_COOKIE = 'view_mode'
export const ACTIVE_CLINIC_COOKIE = 'active_clinic_id'

export type ViewMode = 'clinic' | 'director'

export interface Clinic {
  id: string
  name: string
  city: string | null
  state: string | null
  is_primary: boolean
}

export interface ClinicContext {
  viewMode: ViewMode
  clinics: Clinic[]
  activeClinic: Clinic | null
  homeClinic: Clinic | null   // the user's assigned location (user_profiles.practice_id)
  isAdmin: boolean
}

// Platform-owner account(s) that manage all clinics (Director view). Only these
// can see all clinics, switch clinics, and add clinics — regular Admins can't.
// Built-in platform owners are ALWAYS super admins; SUPER_ADMIN_EMAILS env can add more.
const BUILTIN_SUPER_ADMINS = ['andrew@dna-media.net']
const SUPER_ADMIN_EMAILS = Array.from(new Set([
  ...BUILTIN_SUPER_ADMINS,
  ...(process.env.SUPER_ADMIN_EMAILS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean),
]))

export function isSuperAdmin(email: string | null | undefined): boolean {
  return !!email && SUPER_ADMIN_EMAILS.includes(email.toLowerCase())
}

// ── Per-location config (multi-CRM) ─────────────────────────────────────────
// Make integrations_config scopeable by clinic. Existing global rows are
// assigned to the primary clinic so the current connection keeps working.
let perLocEnsured: Promise<void> | null = null
export function ensurePerLocationConfig(): Promise<void> {
  if (!perLocEnsured) {
    perLocEnsured = (async () => {
      // integration_name was UNIQUE alone → only one CRM row possible. Drop it so
      // each clinic can have its own, keyed by (integration_name, clinic_id).
      await query(`ALTER TABLE integrations_config DROP CONSTRAINT IF EXISTS integrations_config_integration_name_key`).catch(() => {})
      await query(`ALTER TABLE integrations_config ADD COLUMN IF NOT EXISTS clinic_id UUID`)
      // Assign existing (global) rows to the primary clinic.
      await query(`UPDATE integrations_config SET clinic_id = (SELECT id FROM clinics WHERE is_primary LIMIT 1) WHERE clinic_id IS NULL`).catch(() => {})
      await query(`CREATE UNIQUE INDEX IF NOT EXISTS integrations_config_name_clinic_uidx ON integrations_config (integration_name, clinic_id)`).catch(() => {})
    })().catch((e) => { perLocEnsured = null; throw e })
  }
  return perLocEnsured
}

// Super admins can be restricted to specific locations. No rows = sees ALL.
let userLocEnsured: Promise<void> | null = null
export function ensureUserLocations(): Promise<void> {
  if (!userLocEnsured) {
    userLocEnsured = query(`
      CREATE TABLE IF NOT EXISTS user_locations (
        user_id   UUID NOT NULL,
        clinic_id UUID NOT NULL,
        PRIMARY KEY (user_id, clinic_id)
      )
    `).then(() => undefined).catch((e) => { userLocEnsured = null; throw e })
  }
  return userLocEnsured
}

// The clinic ids a super admin is allowed to see, or null for "all locations".
export async function getAssignedClinicIds(userId: string): Promise<string[] | null> {
  await ensureUserLocations()
  const { rows } = await query<{ clinic_id: string }>(
    `SELECT clinic_id FROM user_locations WHERE user_id = $1`, [userId]
  )
  return rows.length ? rows.map((r) => r.clinic_id) : null
}

// The clinic whose CRM the current request should operate on:
//  1. a super admin's switcher-selected location, else
//  2. the logged-in user's assigned home clinic (user_profiles.practice_id), else
//  3. the primary clinic (keeps single-location behavior working).
export async function getActiveClinicId(): Promise<string | null> {
  const store = await cookies()
  const user = await getAuthUserFromCookies()
  if (isSuperAdmin(user?.email)) {
    const selected = store.get(ACTIVE_CLINIC_COOKIE)?.value
    if (selected) return selected
  }
  if (user?.id) {
    try {
      const { rows } = await query<{ practice_id: string | null }>(
        `SELECT practice_id FROM user_profiles WHERE id = $1 LIMIT 1`, [user.id]
      )
      if (rows[0]?.practice_id) return rows[0].practice_id
    } catch { /* ignore */ }
  }
  try {
    const { rows } = await query<{ id: string }>(`SELECT id FROM clinics WHERE is_primary LIMIT 1`)
    return rows[0]?.id ?? null
  } catch { return null }
}

export async function getClinicContext(role: string | null | undefined, email?: string | null): Promise<ClinicContext> {
  const store = await cookies()
  const superAdmin = isSuperAdmin(email)
  const isAdmin = role === 'Admin'
  // Director view is exclusive to the super-admin (platform owner).
  const viewMode: ViewMode =
    superAdmin && store.get(VIEW_MODE_COOKIE)?.value === 'director' ? 'director' : 'clinic'

  let clinics: Clinic[] = []
  try {
    const { rows } = await query<Clinic>(
      `SELECT id, name, city, state, is_primary FROM clinics ORDER BY is_primary DESC, name`
    )
    clinics = rows
  } catch {
    clinics = [] // table may not exist yet on older deploys
  }

  // A super admin assigned to specific locations only sees those.
  if (superAdmin) {
    try {
      const u = await getAuthUserFromCookies()
      if (u?.id) {
        const allowed = await getAssignedClinicIds(u.id)
        if (allowed) clinics = clinics.filter((c) => allowed.includes(c.id))
      }
    } catch { /* ignore */ }
  }

  const primary = clinics.find((c) => c.is_primary) || clinics[0] || null

  // The user's assigned home location (user_profiles.practice_id). This is what
  // makes a user "log into their own location" instead of always the primary.
  let homeClinic: Clinic | null = null
  if (email) {
    try {
      const { rows } = await query<{ practice_id: string | null }>(
        `SELECT practice_id FROM user_profiles WHERE LOWER(email) = LOWER($1) LIMIT 1`,
        [email]
      )
      const pid = rows[0]?.practice_id
      if (pid) homeClinic = clinics.find((c) => c.id === pid) || null
    } catch { /* profile/clinics may not exist yet */ }
  }

  const selectedId = store.get(ACTIVE_CLINIC_COOKIE)?.value
  const selected = selectedId ? clinics.find((c) => c.id === selectedId) : null
  // Director/agency view honors the switcher. In clinic view, a super admin who
  // has "entered" a location uses that selection; a regular user uses their own
  // home clinic (falling back to primary when unassigned).
  const activeClinic =
    viewMode === 'director'
      ? selected || primary
      : superAdmin
        ? selected || homeClinic || primary
        : homeClinic || primary

  return { viewMode, clinics, activeClinic, homeClinic, isAdmin }
}

/**
 * The clinic_id to scope data queries by, or null for "no scoping".
 * Only Director view scopes today. Full per-location data isolation (contacts,
 * calendar, notes, each location's own CRM) is a larger, separate feature — see
 * `homeClinic` on the context for the login-identity piece.
 */
export async function getActiveClinicScope(_role?: string | null, _email?: string | null): Promise<string | null> {
  // Everything is location-specific: scope ALL data to the active location
  // (super admin's selection > user's home clinic > primary).
  return getActiveClinicId()
}
