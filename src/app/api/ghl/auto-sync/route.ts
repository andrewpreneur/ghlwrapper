import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/db/pool'
import { requireAuth } from '@/lib/auth/middleware'

export const runtime = 'nodejs'

// Throttle windows (ms).
const CONTACT_WINDOW = 60 * 1000            // contacts + appointments: every ~1 min
const PAYMENT_WINDOW = 10 * 60 * 1000       // payments: every 10 min (heavier)
const SUBSCRIPTION_WINDOW = 24 * 60 * 60 * 1000 // subscriptions: once per day

// POST /api/ghl/auto-sync — lightweight, throttled background sync fired on load.
// Pulls the CRM delta into the app (contacts + appointments) and refreshes
// subscriptions once per day. No-op when recently synced.
export async function POST(request: NextRequest) {
  const auth = requireAuth(request)
  if (auth instanceof NextResponse) return auth

  try {
    const { ensurePerLocationConfig, getActiveClinicId } = await import('@/lib/clinics/context')
    await ensurePerLocationConfig()
    const cid = await getActiveClinicId()
    const { rows } = await query<{ config_data: Record<string, unknown> | null; status: string }>(
      `SELECT config_data, status FROM integrations_config WHERE integration_name = 'GoHighLevel' AND clinic_id IS NOT DISTINCT FROM $1 LIMIT 1`,
      [cid]
    )
    const cfg = rows[0]
    if (!cfg || cfg.status !== 'connected') {
      return NextResponse.json({ skipped: 'not_connected' })
    }

    const data = (cfg.config_data || {}) as Record<string, unknown>
    const now = Date.now()
    const lastContacts = Number(data.lastAutoSyncAt || 0)
    const lastPayments = Number(data.lastPaymentSyncAt || 0)
    const lastSubs = Number(data.lastSubscriptionSyncAt || 0)

    const doContacts = now - lastContacts > CONTACT_WINDOW
    const doPayments = now - lastPayments > PAYMENT_WINDOW
    const doSubs = now - lastSubs > SUBSCRIPTION_WINDOW

    if (!doContacts && !doPayments && !doSubs) {
      return NextResponse.json({ skipped: 'throttled', changed: 0 })
    }

    const result: Record<string, unknown> = { changed: 0 }
    let changed = 0

    if (doContacts) {
      try {
        const { syncGhlContacts } = await import('@/lib/ghl/provision')
        const r = await syncGhlContacts()
        result.contacts = r
        changed += (r.created || 0) + (r.updated || 0) + (r.restored || 0) + (r.archived || 0)
      } catch (e) {
        result.contacts_error = (e as Error).message
      }
      // Appointments delta (also resolves provider names).
      try {
        const origin = new URL(request.url).origin
        const res = await fetch(`${origin}/api/appointments/sync`, {
          method: 'POST',
          headers: { cookie: request.headers.get('cookie') || '' },
        })
        result.appointments = await res.json().catch(() => ({}))
        changed += (result.appointments as { count?: number })?.count || 0
      } catch (e) {
        result.appointments_error = (e as Error).message
      }
    }

    // Payments (invoices + transactions) for this location — heavier, less often.
    if (doPayments) {
      try {
        const { syncPayments } = await import('@/lib/payments/sync')
        result.payments = await syncPayments()
      } catch (e) {
        result.payments_error = (e as Error).message
      }
    }

    if (doSubs) {
      try {
        const { syncSubscriptions } = await import('@/lib/ghl/subscriptions')
        const r = await syncSubscriptions()
        result.subscriptions = r
      } catch (e) {
        result.subscriptions_error = (e as Error).message
      }
    }

    // Record the sync timestamps back onto the integration config.
    const patch: Record<string, unknown> = {}
    if (doContacts) patch.lastAutoSyncAt = now
    if (doPayments) patch.lastPaymentSyncAt = now
    if (doSubs) patch.lastSubscriptionSyncAt = now
    await query(
      `UPDATE integrations_config SET config_data = COALESCE(config_data, '{}'::jsonb) || $1::jsonb
        WHERE integration_name = 'GoHighLevel' AND clinic_id IS NOT DISTINCT FROM $2`,
      [JSON.stringify(patch), cid]
    )

    result.changed = changed
    return NextResponse.json(result)
  } catch (err: unknown) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 })
  }
}
