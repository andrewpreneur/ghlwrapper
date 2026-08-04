import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/db/pool'
import { requireAuth } from '@/lib/auth/middleware'
import { getActiveClinicId } from '@/lib/clinics/context'
import { ensurePaymentTables } from '@/lib/payments/sync'

export const runtime = 'nodejs'

function num(v: unknown): number { const n = Number(v); return isFinite(n) ? n : 0 }

// GET /api/payments — orders, invoices, transactions, subscriptions, coupons
// + totals for this location. Optional ?start & ?end date filter.
export async function GET(request: NextRequest) {
  const auth = requireAuth(request)
  if (auth instanceof NextResponse) return auth
  await ensurePaymentTables()
  const cid = await getActiveClinicId()
  const sp = new URL(request.url).searchParams
  const start = sp.get('start') || null
  const end = sp.get('end') || null

  const invDate = `COALESCE(issue_date, paid_date, due_date, synced_at::date)`
  const [{ rows: orders }, { rows: invoices }, { rows: transactions }] = await Promise.all([
    query(
      `SELECT * FROM ghl_orders_cache
        WHERE clinic_id IS NOT DISTINCT FROM $1
          AND ($2::date IS NULL OR created_at_ghl::date >= $2::date)
          AND ($3::date IS NULL OR created_at_ghl::date <= $3::date)
        ORDER BY COALESCE(created_at_ghl, synced_at) DESC LIMIT 500`,
      [cid, start, end]
    ),
    query(
      `SELECT * FROM ghl_invoices_cache
        WHERE clinic_id IS NOT DISTINCT FROM $1
          AND ($2::date IS NULL OR ${invDate} >= $2::date)
          AND ($3::date IS NULL OR ${invDate} <= $3::date)
        ORDER BY ${invDate} DESC NULLS LAST LIMIT 500`,
      [cid, start, end]
    ),
    query(
      `SELECT * FROM ghl_transactions_cache
        WHERE clinic_id IS NOT DISTINCT FROM $1
          AND ($2::date IS NULL OR created_at_ghl::date >= $2::date)
          AND ($3::date IS NULL OR created_at_ghl::date <= $3::date)
        ORDER BY COALESCE(created_at_ghl, synced_at) DESC LIMIT 500`,
      [cid, start, end]
    ),
  ])

  // Live (small) — subscriptions + coupons for this location.
  let subscriptions: Record<string, unknown>[] = []
  let coupons: Record<string, unknown>[] = []
  try {
    const { getGHLClient } = await import('@/lib/ghl/getClient')
    const ghl = await getGHLClient()
    const [subs, cps] = await Promise.all([
      ghl.getSubscriptions({ limit: 100 }).catch(() => []),
      ghl.getCoupons().catch(() => []),
    ])
    subscriptions = subs as Record<string, unknown>[]
    coupons = cps
  } catch { /* CRM not connected for this location */ }

  const today = new Date().toISOString().slice(0, 10)
  let paid = 0, pending = 0, overdue = 0
  // Orders drive the totals where present (many locations sell via orders).
  for (const o of orders as Record<string, unknown>[]) {
    const ps = String(o.payment_status || '').toLowerCase()
    const amount = num(o.amount)
    if (ps === 'paid') paid += amount
    else if (['refunded', 'cancelled', 'failed'].includes(ps)) continue
    else pending += amount // unpaid / partially_paid / pending
  }
  for (const inv of invoices as Record<string, unknown>[]) {
    const status = String(inv.status || '').toLowerCase()
    const amount = num(inv.amount)
    if (status === 'paid') paid += amount
    else if (['draft', 'void', 'cancelled', 'deleted'].includes(status)) continue
    else {
      const due = inv.due_date ? String(inv.due_date).slice(0, 10) : null
      if (status === 'overdue' || (due && due < today)) overdue += amount
      else pending += amount
    }
  }

  return NextResponse.json({
    totals: { paid: +paid.toFixed(2), pending: +pending.toFixed(2), overdue: +overdue.toFixed(2) },
    orders, invoices, transactions, subscriptions, coupons,
  })
}

// POST /api/payments — pull invoices + transactions from this location's CRM.
export async function POST(request: NextRequest) {
  const auth = requireAuth(request)
  if (auth instanceof NextResponse) return auth
  try {
    const { syncPayments } = await import('@/lib/payments/sync')
    const result = await syncPayments()
    return NextResponse.json({ success: true, ...result })
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 })
  }
}
