import 'server-only'
import { query } from '@/lib/db/pool'
import { getGHLClient } from '@/lib/ghl/getClient'
import { getActiveClinicId } from '@/lib/clinics/context'

let ensured: Promise<void> | null = null
export function ensurePaymentTables(): Promise<void> {
  if (!ensured) {
    ensured = (async () => {
      await query(`ALTER TABLE ghl_invoices_cache ADD COLUMN IF NOT EXISTS clinic_id UUID`)
      await query(`ALTER TABLE ghl_invoices_cache ADD COLUMN IF NOT EXISTS contact_name TEXT`)
      await query(`ALTER TABLE ghl_invoices_cache ADD COLUMN IF NOT EXISTS line_items JSONB`)
      await query(`ALTER TABLE ghl_invoices_cache ADD COLUMN IF NOT EXISTS currency TEXT`)
      await query(`ALTER TABLE ghl_invoices_cache ADD COLUMN IF NOT EXISTS issue_date DATE`)
      await query(`
        CREATE TABLE IF NOT EXISTS ghl_transactions_cache (
          ghl_transaction_id TEXT PRIMARY KEY,
          clinic_id UUID, ghl_contact_id TEXT, contact_id UUID,
          amount NUMERIC, currency TEXT, status TEXT, payment_method TEXT,
          entity_type TEXT, created_at_ghl TIMESTAMPTZ, raw JSONB, synced_at TIMESTAMPTZ DEFAULT NOW()
        )
      `)
      await query(`ALTER TABLE ghl_transactions_cache ADD COLUMN IF NOT EXISTS contact_name TEXT`)
      await query(`ALTER TABLE ghl_transactions_cache ADD COLUMN IF NOT EXISTS source_name TEXT`)
      await query(`CREATE INDEX IF NOT EXISTS ghl_transactions_clinic_idx ON ghl_transactions_cache (clinic_id)`)
      await query(`
        CREATE TABLE IF NOT EXISTS ghl_orders_cache (
          ghl_order_id TEXT PRIMARY KEY,
          clinic_id UUID, ghl_contact_id TEXT, contact_id UUID, contact_name TEXT,
          amount NUMERIC, subtotal NUMERIC, discount NUMERIC, currency TEXT,
          status TEXT, payment_status TEXT, total_products INTEGER, source_name TEXT,
          created_at_ghl TIMESTAMPTZ, raw JSONB, synced_at TIMESTAMPTZ DEFAULT NOW()
        )
      `)
      await query(`CREATE INDEX IF NOT EXISTS ghl_orders_clinic_idx ON ghl_orders_cache (clinic_id)`)
    })().catch((e) => { ensured = null; throw e })
  }
  return ensured
}

const num = (v: unknown): number => { const n = Number(v); return isFinite(n) ? n : 0 }

// Pull invoices + transactions from a location's CRM into the per-clinic caches.
export async function syncPayments(clinicId?: string): Promise<{ invoices: number; transactions: number; orders: number }> {
  await ensurePaymentTables()
  const cid = clinicId ?? await getActiveClinicId()
  const ghl = await getGHLClient(clinicId)
  const result = { invoices: 0, transactions: 0, orders: 0 }

  try {
    const invoices = (await ghl.getInvoices({ limit: 100 })) as Record<string, unknown>[]
    for (const inv of invoices) {
      const invId = (inv._id || inv.id) as string | undefined
      if (!invId) continue
      const cd = inv.contactDetails as Record<string, unknown> | undefined
      const ghlContactId = (cd?.id || inv.contactId) as string | undefined
      const contactName = (cd?.name || [cd?.firstName, cd?.lastName].filter(Boolean).join(' ') || inv.contactName) as string || null
      const amount = num(inv.total ?? inv.amount ?? inv.amountDue)
      const status = String(inv.status || 'unknown')
      const dueDate = (inv.dueDate as string) || null
      const issueDate = (inv.issueDate || inv.invoiceDate || inv.createdAt || inv.createdOn) as string || null
      const paidDate = ((inv.paidAt || inv.paidDate || (String(status).toLowerCase() === 'paid' ? inv.updatedAt : null)) as string) || null
      const currency = (inv.currency as string) || 'USD'
      const items = (inv.invoiceItems || inv.items || inv.lineItems || []) as Record<string, unknown>[]
      const lineItems = Array.isArray(items) ? items.map((it) => ({
        name: (it.name || it.productName || it.description) as string || 'Item',
        qty: Number(it.qty ?? it.quantity ?? 1),
        amount: num(it.amount ?? it.price ?? it.total),
      })) : []
      let contactId: string | null = null
      if (ghlContactId) {
        const { rows } = await query<{ id: string }>(`SELECT id FROM contacts WHERE ghl_contact_id = $1 AND deleted_at IS NULL LIMIT 1`, [ghlContactId])
        contactId = rows[0]?.id || null
      }
      await query(
        `INSERT INTO ghl_invoices_cache (ghl_invoice_id, clinic_id, contact_id, ghl_contact_id, contact_name, invoice_number, amount, currency, status, issue_date, due_date, paid_date, line_items, synced_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,NOW(),NOW())
         ON CONFLICT (ghl_invoice_id) DO UPDATE SET
           clinic_id = EXCLUDED.clinic_id, contact_id = EXCLUDED.contact_id, ghl_contact_id = EXCLUDED.ghl_contact_id,
           contact_name = EXCLUDED.contact_name, invoice_number = EXCLUDED.invoice_number, amount = EXCLUDED.amount,
           currency = EXCLUDED.currency, status = EXCLUDED.status, issue_date = EXCLUDED.issue_date,
           due_date = EXCLUDED.due_date, paid_date = EXCLUDED.paid_date, line_items = EXCLUDED.line_items, updated_at = NOW()`,
        [invId, cid, contactId, ghlContactId || null, contactName, (inv.invoiceNumber || inv.number) as string || null, amount, currency, status, issueDate, dueDate, paidDate, JSON.stringify(lineItems)]
      )
      result.invoices++
    }
  } catch (e) { console.warn('[payments] invoice sync:', (e as Error).message) }

  try {
    const txns = await ghl.getTransactions({ limit: 100 })
    for (const t of txns) {
      const tid = (t._id || t.id) as string | undefined
      if (!tid) continue
      const ghlContactId = (t.contactId || (t.contactSnapshot as Record<string, unknown>)?.id) as string | undefined
      let contactId: string | null = null
      if (ghlContactId) {
        const { rows } = await query<{ id: string }>(`SELECT id FROM contacts WHERE ghl_contact_id = $1 AND deleted_at IS NULL LIMIT 1`, [ghlContactId])
        contactId = rows[0]?.id || null
      }
      const pm = (typeof t.paymentMethod === 'object' ? (t.paymentMethod as Record<string, unknown>)?.type : t.paymentMethod) as string | undefined
      await query(
        `INSERT INTO ghl_transactions_cache (ghl_transaction_id, clinic_id, ghl_contact_id, contact_id, contact_name, source_name, amount, currency, status, payment_method, entity_type, created_at_ghl, raw, synced_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,NOW())
         ON CONFLICT (ghl_transaction_id) DO UPDATE SET
           clinic_id = EXCLUDED.clinic_id, contact_id = EXCLUDED.contact_id, contact_name = EXCLUDED.contact_name,
           source_name = EXCLUDED.source_name, amount = EXCLUDED.amount, status = EXCLUDED.status,
           payment_method = EXCLUDED.payment_method, raw = EXCLUDED.raw, synced_at = NOW()`,
        [
          tid, cid, ghlContactId || null, contactId,
          (t.contactName as string) || null, (t.entitySourceName as string) || null,
          num(t.amount), (t.currency as string) || 'USD', String(t.status || ''),
          (t.paymentProviderType || pm) as string || null,
          (t.entityType as string) || null,
          (t.createdAt || t.createdOn) as string || null,
          JSON.stringify(t),
        ]
      )
      result.transactions++
    }
  } catch (e) { console.warn('[payments] transaction sync:', (e as Error).message) }

  // Orders (the primary sales record for many locations)
  try {
    const orders = await ghl.getOrders({ limit: 100 })
    for (const o of orders) {
      const oid = (o._id || o.id) as string | undefined
      if (!oid) continue
      const ghlContactId = o.contactId as string | undefined
      let contactId: string | null = null
      if (ghlContactId) {
        const { rows } = await query<{ id: string }>(`SELECT id FROM contacts WHERE ghl_contact_id = $1 AND deleted_at IS NULL LIMIT 1`, [ghlContactId])
        contactId = rows[0]?.id || null
      }
      await query(
        `INSERT INTO ghl_orders_cache (ghl_order_id, clinic_id, ghl_contact_id, contact_id, contact_name, amount, subtotal, discount, currency, status, payment_status, total_products, source_name, created_at_ghl, raw, synced_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb,NOW())
         ON CONFLICT (ghl_order_id) DO UPDATE SET
           clinic_id = EXCLUDED.clinic_id, contact_id = EXCLUDED.contact_id, contact_name = EXCLUDED.contact_name,
           amount = EXCLUDED.amount, subtotal = EXCLUDED.subtotal, discount = EXCLUDED.discount,
           status = EXCLUDED.status, payment_status = EXCLUDED.payment_status, total_products = EXCLUDED.total_products,
           source_name = EXCLUDED.source_name, raw = EXCLUDED.raw, synced_at = NOW()`,
        [
          oid, cid, ghlContactId || null, contactId, (o.contactName as string) || null,
          num(o.amount), num(o.subtotal), num(o.discount), (o.currency as string) || 'USD',
          String(o.status || ''), String(o.paymentStatus || ''), Number(o.totalProducts ?? 0),
          (o.sourceName as string) || null, (o.createdAt || o.createdOn) as string || null,
          JSON.stringify(o),
        ]
      )
      result.orders = (result.orders || 0) + 1
    }
  } catch (e) { console.warn('[payments] order sync:', (e as Error).message) }

  return result
}
