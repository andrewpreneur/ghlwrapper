import { query } from '@/lib/db/pool'
import { decryptToken } from './token'
import { GHLClient } from './client'

// Resolve the CRM client for a specific location. When no clinicId is passed we
// use the current request's active location (the user's assigned clinic, or a
// super admin's selected one). Each location has its own CRM connection.
export async function getGHLClient(clinicId?: string): Promise<GHLClient> {
  const { ensurePerLocationConfig, getActiveClinicId } = await import('@/lib/clinics/context')
  await ensurePerLocationConfig()
  const cid = clinicId ?? await getActiveClinicId()

  const { rows } = await query<{ api_key: string; config_data: Record<string, string> }>(
    `SELECT api_key, config_data
       FROM integrations_config
      WHERE integration_name = 'GoHighLevel'
        AND status = 'connected'
        AND clinic_id = $1
      LIMIT 1`,
    [cid]
  )

  const data = rows[0]
  if (!data) {
    throw new Error('CRM not connected for this location. Connect it in Settings → CRM.')
  }

  const token = decryptToken(data.api_key)
  const locationId = (data.config_data as Record<string, string>)?.locationId

  if (!token || !locationId) {
    throw new Error('CRM credentials incomplete. Please reconnect in Settings.')
  }

  return new GHLClient({ token, locationId })
}
