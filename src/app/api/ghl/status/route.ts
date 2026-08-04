import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/db/pool'
import { requireAuth } from '@/lib/auth/middleware'
import { getGHLClient } from '@/lib/ghl/getClient'
import { ensurePerLocationConfig, getActiveClinicId } from '@/lib/clinics/context'

export const runtime = 'nodejs'

export async function GET() {
  try {
    await ensurePerLocationConfig()
    const cid = await getActiveClinicId()
    const { rows: clinicRows } = await query<{ name: string }>(`SELECT name FROM clinics WHERE id = $1 LIMIT 1`, [cid])
    const clinicName = clinicRows[0]?.name ?? null
    const { rows: cfgRows } = await query<{ status: string; config_data: Record<string, string> }>(
      `SELECT * FROM integrations_config WHERE integration_name = 'GoHighLevel' AND clinic_id IS NOT DISTINCT FROM $1 LIMIT 1`,
      [cid]
    )
    const config = cfgRows[0]
    if (!config) {
      return NextResponse.json({ connected: false, config: null, clinicName })
    }

    let testOk = false
    let profile = null
    try {
      const ghl = await getGHLClient()
      profile = await ghl.getLocation()
      testOk = true
    } catch {}

    const { rows: syncRows } = await query<{ sync_date: string }>(
      `SELECT * FROM ghl_sync_log ORDER BY sync_date DESC LIMIT 1`
    )

    return NextResponse.json({
      connected: config.status === 'connected' && testOk,
      status: config.status,
      locationId: (config.config_data as Record<string, string>)?.locationId,
      lastSync: syncRows[0]?.sync_date,
      profile,
    })
  } catch (error: unknown) {
    return NextResponse.json({ error: (error as Error).message }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = requireAuth(request)
    if (auth instanceof NextResponse) return auth

    const body = await request.json()
    const { token, locationId, action } = body

    if (action === 'disconnect') {
      await ensurePerLocationConfig()
      const cid = await getActiveClinicId()
      await query(
        `UPDATE integrations_config
            SET status = 'disconnected', api_key = '', updated_at = NOW()
          WHERE integration_name = 'GoHighLevel' AND clinic_id IS NOT DISTINCT FROM $1`,
        [cid]
      )
      return NextResponse.json({ success: true })
    }

    if (action === 'connect') {
      const { connectGhl, syncGhlContacts } = await import('@/lib/ghl/provision')
      try {
        const { profile } = await connectGhl({ token, locationId, userId: auth.id })
        // Auto-sync everything for this location on connect.
        const sync: Record<string, unknown> = {}
        try { sync.contacts = await syncGhlContacts() } catch (e) { sync.contacts_error = (e as Error).message }
        try {
          const { syncPayments } = await import('@/lib/payments/sync')
          sync.payments = await syncPayments()
        } catch (e) { sync.payments_error = (e as Error).message }
        try {
          const origin = new URL(request.url).origin
          await fetch(`${origin}/api/appointments/sync`, { method: 'POST', headers: { cookie: request.headers.get('cookie') || '' } })
          sync.appointments = true
        } catch { /* non-fatal */ }
        return NextResponse.json({ success: true, profile, sync })
      } catch (e) {
        return NextResponse.json({ error: (e as Error).message }, { status: 400 })
      }
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
  } catch (error: unknown) {
    return NextResponse.json({ error: (error as Error).message }, { status: 500 })
  }
}
