import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/db/pool'
import { requireAuth } from '@/lib/auth/middleware'
import { getGHLClient } from '@/lib/ghl/getClient'

export const runtime = 'nodejs'

// GET /api/ghl/invoices — return cached invoices (read-only)
export async function GET(request: NextRequest) {
  const auth = requireAuth(request)
  if (auth instanceof NextResponse) return auth
  const { rows } = await query(
    `SELECT * FROM ghl_invoices_cache ORDER BY COALESCE(due_date, synced_at) DESC LIMIT 200`
  )
  return NextResponse.json({ invoices: rows })
}

// POST /api/ghl/invoices — import/sync invoices + payment status from the CRM
// into ghl_invoices_cache. Does NOT create anything in the CRM (read-only pull).
export async function POST(request: NextRequest) {
  const auth = requireAuth(request)
  if (auth instanceof NextResponse) return auth

  try {
    const crm = await getGHLClient()
    const invoices = (await crm.getInvoices({ limit: 100 })) as Record<string, unknown>[]

    let imported = 0
    let updated = 0
    let paid = 0

    for (const inv of invoices) {
      const crmInvoiceId = (inv._id || inv.id) as string | undefined
      if (!crmInvoiceId) continue

      const contactDetails = inv.contactDetails as Record<string, unknown> | undefined
      const ghlContactId = (contactDetails?.id || inv.contactId) as string | undefined
      const invoiceNumber = (inv.invoiceNumber || inv.number) as string | undefined
      const amount = Number(inv.total ?? inv.amount ?? inv.amountDue ?? 0)
      const status = (inv.status as string) || 'unknown'
      const dueDate = (inv.dueDate as string) || null
      const paidDate = (inv.paidAt || inv.paidDate) as string | null || null
      if (String(status).toLowerCase() === 'paid') paid++

      // Link to a contact by CRM contact id when possible.
      let contactId: string | null = null
      if (ghlContactId) {
        const { rows } = await query<{ id: string }>(
          `SELECT id FROM contacts WHERE ghl_contact_id = $1 AND deleted_at IS NULL LIMIT 1`,
          [ghlContactId]
        )
        contactId = rows[0]?.id ?? null
      }

      const { rows: existing } = await query<{ id: string }>(
        `SELECT id FROM ghl_invoices_cache WHERE ghl_invoice_id = $1 LIMIT 1`,
        [crmInvoiceId]
      )

      if (existing[0]) {
        await query(
          `UPDATE ghl_invoices_cache
              SET contact_id = COALESCE($1, contact_id), ghl_contact_id = $2, invoice_number = $3,
                  amount = $4, status = $5, due_date = $6, paid_date = $7, updated_at = NOW()
            WHERE id = $8`,
          [contactId, ghlContactId || null, invoiceNumber || null, amount, status, dueDate, paidDate, existing[0].id]
        )
        updated++
      } else {
        await query(
          `INSERT INTO ghl_invoices_cache
             (ghl_invoice_id, contact_id, ghl_contact_id, invoice_number, amount, status, due_date, paid_date, synced_at, updated_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,NOW(),NOW())`,
          [crmInvoiceId, contactId, ghlContactId || null, invoiceNumber || null, amount, status, dueDate, paidDate]
        )
        imported++
      }
    }

    return NextResponse.json({
      success: true,
      total: invoices.length,
      imported,
      updated,
      paid_count: paid,
    })
  } catch (err: unknown) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 })
  }
}
