import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/db/pool'
import { partnerKeyValid } from '@/lib/auth/partner'
import { connectGhl } from '@/lib/ghl/provision'
import { readJsonBody } from '@/lib/http/body'

export const runtime = 'nodejs'

// POST /api/partner/crm/connect — connect (or reconnect) GoHighLevel.
// Body: { token* (Private Integration Token), location_id* }
// Validates the credentials against the CRM, stores them encrypted.
export async function POST(request: NextRequest) {
  if (!partnerKeyValid(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const { obj: b, keys } = await readJsonBody(request)
    const token = (b.token || b.private_integration_token || b.pit) as string | undefined
    const locationId = (b.location_id || b.locationId) as string | undefined
    if (!token || !locationId) {
      return NextResponse.json(
        { error: 'token and location_id are required', received_keys: keys },
        { status: 400 }
      )
    }

    // Which app location this CRM belongs to (per-location). Accept an id or resolve
    // by name; default to the primary clinic when unspecified.
    let clinicId = (b.clinic_id || b.location_id) as string | undefined | null
    const clinicName = (b.clinic_name || b.location_name) as string | undefined
    if (!clinicId && clinicName) {
      const { rows } = await query<{ id: string }>(`SELECT id FROM clinics WHERE LOWER(name) = LOWER($1) LIMIT 1`, [String(clinicName)])
      clinicId = rows[0]?.id
    }
    if (!clinicId) {
      const { rows } = await query<{ id: string }>(`SELECT id FROM clinics WHERE is_primary LIMIT 1`)
      clinicId = rows[0]?.id ?? null
    }

    const { profile } = await connectGhl({ token, locationId, clinicId })

    await query(
      `INSERT INTO audit_logs (user_id, action, resource_type, new_value)
       VALUES (NULL, 'PARTNER_CRM_CONNECTED', 'integrations_config', $1)`,
      [JSON.stringify({ location_id: locationId, via: 'partner_api' })]
    ).catch(() => {})

    return NextResponse.json({ success: true, connected: true, location_id: locationId, profile })
  } catch (err: unknown) {
    return NextResponse.json({ error: (err as Error).message }, { status: 400 })
  }
}
