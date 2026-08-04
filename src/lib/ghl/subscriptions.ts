import 'server-only'
import { query } from '@/lib/db/pool'
import { getGHLClient } from '@/lib/ghl/getClient'

let tableEnsured: Promise<void> | null = null
export function ensureSubscriptionsTable(): Promise<void> {
  if (!tableEnsured) {
    tableEnsured = (async () => {
      await query(`
        CREATE TABLE IF NOT EXISTS ghl_subscriptions_cache (
          ghl_subscription_id TEXT PRIMARY KEY,
          ghl_contact_id      TEXT,
          contact_id          UUID,
          title               TEXT,
          amount              NUMERIC,
          currency            TEXT,
          interval            TEXT,
          status              TEXT,
          raw                 JSONB,
          synced_at           TIMESTAMPTZ DEFAULT NOW()
        )
      `)
      await query(`CREATE INDEX IF NOT EXISTS ghl_subscriptions_contact_idx ON ghl_subscriptions_cache (contact_id)`)
      await query(`CREATE INDEX IF NOT EXISTS ghl_subscriptions_contact_idx ON ghl_subscriptions_cache (ghl_contact_id)`)
    })().catch((e) => { tableEnsured = null; throw e })
  }
  return tableEnsured
}

function pick<T = unknown>(obj: Record<string, unknown>, keys: string[]): T | null {
  for (const k of keys) {
    const parts = k.split('.')
    let cur: unknown = obj
    for (const p of parts) {
      if (cur && typeof cur === 'object' && p in (cur as Record<string, unknown>)) cur = (cur as Record<string, unknown>)[p]
      else { cur = undefined; break }
    }
    if (cur !== undefined && cur !== null && cur !== '') return cur as T
  }
  return null
}

// GHL subscription shapes vary; extract title/amount/interval defensively.
export function mapSubscription(s: Record<string, unknown>) {
  const id = pick<string>(s, ['_id', 'id', 'subscriptionId', 'subscription_id'])
  const contactId = pick<string>(s, ['contactId', 'contact_id'])
  const title = pick<string>(s, [
    'entitySourceName', 'productName', 'product.name', 'name', 'title', 'planName',
    'items.0.name', 'lineItems.0.name', 'description',
  ]) || 'Subscription'
  const amount = pick<number | string>(s, ['amount', 'subTotal', 'total', 'price', 'amountDue', 'recurring.amount'])
  const currency = pick<string>(s, ['currency']) || 'USD'
  const interval = pick<string>(s, [
    'interval', 'recurring.interval', 'schedule.interval', 'priceDetails.recurring.interval',
    'billingCycle', 'recurringInterval', 'recurring.intervalType',
  ])
  const status = pick<string>(s, ['status']) || 'active'
  return { id, contactId, title, amount: amount != null ? Number(amount) : null, currency, interval, status }
}

// Pull all GHL subscriptions and upsert into the cache, mapping to contacts by
// contact id. Returns the number of subscriptions cached.
export async function syncSubscriptions(): Promise<{ count: number }> {
  await ensureSubscriptionsTable()
  const ghl = await getGHLClient()

  const all: Record<string, unknown>[] = []
  for (let offset = 0; offset < 5000; offset += 100) {
    const page = await ghl.getSubscriptions({ limit: 100, offset })
    if (!page.length) break
    all.push(...page)
    if (page.length < 100) break
  }

  let count = 0
  for (const raw of all) {
    const m = mapSubscription(raw)
    if (!m.id) continue

    let contactId: string | null = null
    if (m.contactId) {
      const { rows } = await query<{ id: string }>(
        `SELECT id FROM contacts WHERE ghl_contact_id = $1 AND deleted_at IS NULL LIMIT 1`,
        [m.contactId]
      )
      contactId = rows[0]?.id || null
    }

    await query(
      `INSERT INTO ghl_subscriptions_cache
         (ghl_subscription_id, ghl_contact_id, contact_id, title, amount, currency, interval, status, raw, synced_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb, NOW())
       ON CONFLICT (ghl_subscription_id) DO UPDATE SET
         ghl_contact_id = EXCLUDED.ghl_contact_id,
         contact_id     = EXCLUDED.contact_id,
         title          = EXCLUDED.title,
         amount         = EXCLUDED.amount,
         currency       = EXCLUDED.currency,
         interval       = EXCLUDED.interval,
         status         = EXCLUDED.status,
         raw            = EXCLUDED.raw,
         synced_at      = NOW()`,
      [m.id, m.contactId, contactId, m.title, m.amount, m.currency, m.interval, m.status, JSON.stringify(raw)]
    )
    count++
  }
  return { count }
}
