import 'server-only'
import { query } from '@/lib/db/pool'

// The CRM inbound webhook that runs the invite workflow. Optional — set
// GHL_BULK_INVITE_WEBHOOK_URL to enable; invites are skipped when unset.
export const INVITE_WEBHOOK_URL = process.env.GHL_BULK_INVITE_WEBHOOK_URL || ''

export interface InviteWebhookPayload {
  email: string
  name?: string
  first_name?: string
  last_name?: string
  role?: string
  password?: string
  clinic_id?: string | null
  clinic_name?: string | null
  ghl_location_id?: string | null
}

// The connected GoHighLevel location id for the current (or given) location.
export async function getGhlLocationId(clinicId?: string): Promise<string | null> {
  try {
    const { ensurePerLocationConfig, getActiveClinicId } = await import('@/lib/clinics/context')
    await ensurePerLocationConfig()
    const cid = clinicId ?? await getActiveClinicId()
    const { rows } = await query<{ config_data: Record<string, string> }>(
      `SELECT config_data FROM integrations_config
        WHERE integration_name = 'GoHighLevel' AND status = 'connected' AND clinic_id = $1 LIMIT 1`,
      [cid]
    )
    return (rows[0]?.config_data as Record<string, string> | undefined)?.locationId || null
  } catch {
    return null
  }
}

// Fire the CRM invite workflow for one user. Non-throwing — returns a result so
// callers can create the app user regardless of webhook success.
export async function fireInviteWebhook(p: InviteWebhookPayload): Promise<{ ok: boolean; status?: number; error?: string }> {
  if (!INVITE_WEBHOOK_URL) return { ok: false, error: 'invite webhook not configured' }
  try {
    const res = await fetch(INVITE_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...p,
        location_id: p.clinic_id ?? null, // alias for the workflow
        source: 'user_invite',
      }),
    })
    return res.ok ? { ok: true, status: res.status } : { ok: false, status: res.status }
  } catch (e) {
    return { ok: false, error: (e as Error).message }
  }
}
