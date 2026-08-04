import 'server-only'
import { query } from '@/lib/db/pool'

// ============================================================
// Per-location feature switches.
//
// clinics.features is a JSONB column: { [featureKey]: boolean }.
// A NULL column (or a missing key) means the feature is ENABLED —
// locations get everything until something is explicitly turned off.
// ============================================================

export interface ToggleableFeature {
  key: string
  label: string
  desc: string
}

// Module keys from src/lib/auth/permissions.ts MODULES that may be switched
// off per location. Core modules (dashboard, contacts, users, settings,
// director) are intentionally NOT listed here.
export const TOGGLEABLE_FEATURES: ToggleableFeature[] = [
  { key: 'conversations', label: 'Conversations', desc: 'Two-way messaging with contacts (SMS & email inbox).' },
  { key: 'opportunities', label: 'Opportunities', desc: 'Sales pipelines and opportunity tracking.' },
  { key: 'calendar',      label: 'Calendar',      desc: 'Appointment scheduling and calendar views.' },
  { key: 'payments',      label: 'Payments',      desc: 'Invoices, transactions, and payment history.' },
  { key: 'products',      label: 'Products',      desc: 'Product and price catalog management.' },
  { key: 'automation',    label: 'Automation',    desc: 'Automated workflows and campaign triggers.' },
  { key: 'reports',       label: 'Reports',       desc: 'Performance reporting and analytics.' },
]

const KNOWN_KEYS = new Set(TOGGLEABLE_FEATURES.map((f) => f.key))

/** Every toggleable feature set to `true`. */
function allEnabled(): Record<string, boolean> {
  return Object.fromEntries(TOGGLEABLE_FEATURES.map((f) => [f.key, true]))
}

/**
 * The feature map for a clinic. A null clinicId, a NULL features column, or a
 * missing key all default to enabled (true).
 */
export async function getClinicFeatures(clinicId: string | null): Promise<Record<string, boolean>> {
  const features = allEnabled()
  if (!clinicId) return features
  try {
    const { rows } = await query<{ features: Record<string, unknown> | null }>(
      `SELECT features FROM clinics WHERE id = $1 LIMIT 1`,
      [clinicId]
    )
    const stored = rows[0]?.features
    if (stored && typeof stored === 'object') {
      for (const key of Object.keys(features)) {
        if (typeof stored[key] === 'boolean') features[key] = stored[key] as boolean
      }
    }
  } catch {
    // Column/table missing on older deploys → everything enabled.
  }
  return features
}

/**
 * Merge a partial { key: boolean } patch into the stored JSON. Unknown keys
 * and non-boolean values are ignored. Returns the resulting full feature map.
 */
export async function setClinicFeatures(
  clinicId: string,
  patch: Record<string, boolean>
): Promise<Record<string, boolean>> {
  const clean: Record<string, boolean> = {}
  for (const [key, value] of Object.entries(patch)) {
    if (KNOWN_KEYS.has(key) && typeof value === 'boolean') clean[key] = value
  }
  if (Object.keys(clean).length > 0) {
    await query(
      `UPDATE clinics SET features = COALESCE(features,'{}'::jsonb) || $2::jsonb WHERE id = $1`,
      [clinicId, JSON.stringify(clean)]
    )
  }
  return getClinicFeatures(clinicId)
}
