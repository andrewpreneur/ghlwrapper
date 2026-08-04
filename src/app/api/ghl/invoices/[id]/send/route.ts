import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth/middleware'
import { getGHLClient } from '@/lib/ghl/getClient'
import type { GHLClient } from '@/lib/ghl/client'

export const runtime = 'nodejs'

const ACTIONS = ['email', 'sms', 'sms_and_email'] as const
type SendAction = (typeof ACTIONS)[number]

// Some accounts require a userId on send — try without, then retry with a
// location user if the CRM asks for one.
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

// POST /api/ghl/invoices/:id/send — send an existing CRM invoice.
// Body (optional): { action: 'email' | 'sms' | 'sms_and_email' }
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = requireAuth(request)
  if (auth instanceof NextResponse) return auth
  const { id } = await params

  let action: SendAction = 'email'
  try {
    const body = await request.json()
    if (ACTIONS.includes(body?.action)) action = body.action
  } catch {
    /* empty body is fine */
  }

  try {
    const ghl = await getGHLClient()
    const result = await sendWithUserFallback(ghl, id, action)
    return NextResponse.json({ sent: true, result })
  } catch (e: unknown) {
    const msg = (e as Error)?.message || 'Invoice send failed'
    if (/not connected|credentials incomplete/i.test(msg)) {
      return NextResponse.json({ error: msg, notConnected: true }, { status: 400 })
    }
    const status = (e as { status?: number })?.status
    if (status === 404) return NextResponse.json({ error: 'Invoice not found' }, { status: 404 })
    return NextResponse.json({ error: msg }, { status: status && status >= 400 && status < 500 ? 400 : 502 })
  }
}
