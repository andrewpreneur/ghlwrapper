import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth/middleware'
import { getGHLClient } from '@/lib/ghl/getClient'
import { getGhlLocationId } from '@/lib/ghl/inviteWebhook'
import { normalizePhone, type GHLClient } from '@/lib/ghl/client'
import { query } from '@/lib/db/pool'
import { getActiveClinicId } from '@/lib/clinics/context'

export const runtime = 'nodejs'

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const ACTIONS = ['email', 'sms', 'sms_and_email'] as const
type SendAction = (typeof ACTIONS)[number]

interface CreateBody {
  contact?: { ghlContactId?: string; name?: string; email?: string; phone?: string }
  items?: { name?: string; qty?: number; amount?: number }[]
  issueDate?: string
  dueDate?: string
  title?: string
  sendNow?: boolean
  action?: SendAction
}

// The CRM's invoice send requires a userId in some accounts. Try without one
// first; if the CRM complains, resolve a location user and retry with it.
async function sendWithUserFallback(ghl: GHLClient, invoiceId: string, action: SendAction) {
  const base = { action, liveMode: true }
  try {
    return await ghl.sendInvoice(invoiceId, base)
  } catch (e: unknown) {
    if (!/userid/i.test((e as Error).message || '')) throw e
    const users = await ghl.getUsers()
    const userId = users[0]?.id
    if (!userId) throw e
    return await ghl.sendInvoice(invoiceId, { ...base, userId })
  }
}

// POST /api/ghl/invoices/create — create an invoice in the CRM (and optionally
// send it right away). Body:
// { contact: { ghlContactId, name, email?, phone? },
//   items: [{ name, qty, amount }], issueDate, dueDate,
//   title?, sendNow?, action? }
export async function POST(request: NextRequest) {
  const auth = requireAuth(request)
  if (auth instanceof NextResponse) return auth

  let body: CreateBody
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  const contact = body.contact
  if (!contact?.ghlContactId || !contact?.name?.trim()) {
    return NextResponse.json({ error: 'A CRM-linked contact is required' }, { status: 400 })
  }
  const items = (body.items || [])
    .map((it) => ({ name: it.name?.trim() || '', qty: Math.max(1, Math.round(Number(it.qty) || 1)), amount: Number(it.amount) }))
    .filter((it) => it.name)
  if (items.length === 0) {
    return NextResponse.json({ error: 'At least one line item with a name is required' }, { status: 400 })
  }
  if (items.some((it) => !Number.isFinite(it.amount) || it.amount < 0)) {
    return NextResponse.json({ error: 'Line item amounts must be zero or more' }, { status: 400 })
  }
  if (!body.issueDate || !DATE_RE.test(body.issueDate) || !body.dueDate || !DATE_RE.test(body.dueDate)) {
    return NextResponse.json({ error: 'issueDate and dueDate are required (YYYY-MM-DD)' }, { status: 400 })
  }
  if (body.dueDate < body.issueDate) {
    return NextResponse.json({ error: 'Due date cannot be before the issue date' }, { status: 400 })
  }
  const action: SendAction = ACTIONS.includes(body.action as SendAction) ? (body.action as SendAction) : 'email'

  try {
    const ghl = await getGHLClient()
    const locationId = await getGhlLocationId()
    if (!locationId) {
      return NextResponse.json({ error: 'CRM not connected for this location.', notConnected: true }, { status: 400 })
    }

    const phone = normalizePhone(contact.phone)
    const email = contact.email?.trim() || undefined
    const invoiceItems = items.map((it) => ({ name: it.name, qty: it.qty, amount: it.amount, currency: 'USD' }))

    // businessDetails.name is required — use the active location's name.
    const businessName = await getActiveClinicId()
      .then((cid) => query<{ name: string }>(`SELECT name FROM clinics WHERE id = $1`, [cid]))
      .then((r) => r.rows[0]?.name?.trim() || 'Simply SaaS')
      .catch(() => 'Simply SaaS')

    const payload: Record<string, unknown> = {
      // The client injects locationId; invoices additionally want altId/altType.
      altId: locationId,
      altType: 'location',
      name: body.title?.trim() || `Invoice for ${contact.name.trim()}`,
      ...(body.title?.trim() ? { title: body.title.trim() } : {}),
      // businessDetails.name is required by the CRM's invoice validation.
      businessDetails: { name: businessName },
      currency: 'USD',
      // Docs call the array `items`; list responses use `invoiceItems` — send
      // both so either accepted shape works.
      items: invoiceItems,
      invoiceItems,
      contactDetails: {
        id: contact.ghlContactId,
        name: contact.name.trim(),
        ...(email ? { email } : {}),
        ...(phone ? { phoneNo: phone } : {}),
      },
      sentTo: {
        ...(email ? { email: [email] } : {}),
        ...(phone ? { phoneNo: [phone] } : {}),
      },
      issueDate: body.issueDate,
      dueDate: body.dueDate,
      liveMode: true,
    }

    const invoice = (await ghl.createInvoice(payload)) as Record<string, unknown>

    let sent = false
    let sendError: string | null = null
    if (body.sendNow) {
      const invoiceId = (invoice._id || invoice.id) as string | undefined
      if (!invoiceId) {
        sendError = 'Invoice was created but the CRM did not return an invoice id to send.'
      } else {
        try {
          await sendWithUserFallback(ghl, invoiceId, action)
          sent = true
        } catch (e: unknown) {
          sendError = `Invoice created, but sending failed: ${(e as Error).message}`
        }
      }
    }

    return NextResponse.json({ invoice, sent, ...(sendError ? { sendError } : {}) })
  } catch (e: unknown) {
    const msg = (e as Error)?.message || 'Invoice creation failed'
    if (/not connected|credentials incomplete/i.test(msg)) {
      return NextResponse.json({ error: msg, notConnected: true }, { status: 400 })
    }
    const status = (e as { status?: number })?.status
    return NextResponse.json({ error: msg }, { status: status && status >= 400 && status < 500 ? 400 : 502 })
  }
}
