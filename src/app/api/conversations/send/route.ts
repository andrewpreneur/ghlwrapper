import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth/middleware'
import { getGHLClient } from '@/lib/ghl/getClient'
import { crmErrorResponse } from '../crmError'

export const runtime = 'nodejs'

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

// Channels the composer can send through. IG/FB/WhatsApp require an existing
// thread on that platform (the CRM rejects them otherwise — we pass its error through).
const SEND_TYPES = ['SMS', 'Email', 'WhatsApp', 'IG', 'FB'] as const
type SendType = (typeof SEND_TYPES)[number]

// POST /api/conversations/send — send a message to a contact.
// Body: { type: 'SMS' | 'Email' | 'WhatsApp' | 'IG' | 'FB', contactId, message, subject? }
export async function POST(request: NextRequest) {
  const auth = requireAuth(request)
  if (auth instanceof NextResponse) return auth

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  const { type, contactId, message, subject } = body

  if (typeof type !== 'string' || !SEND_TYPES.includes(type as SendType)) {
    return NextResponse.json(
      { error: `type must be one of: ${SEND_TYPES.join(', ')}` },
      { status: 400 }
    )
  }
  if (typeof contactId !== 'string' || !contactId.trim()) {
    return NextResponse.json({ error: 'contactId is required' }, { status: 400 })
  }
  if (typeof message !== 'string' || !message.trim()) {
    return NextResponse.json({ error: 'Message cannot be empty' }, { status: 400 })
  }

  const text = message.trim()
  const cleanSubject = typeof subject === 'string' && subject.trim() ? subject.trim() : undefined

  try {
    const ghl = await getGHLClient()
    const result = await ghl.sendMessage({
      type: type as SendType,
      contactId: contactId.trim(),
      message: text,
      ...(type === 'Email'
        ? {
            subject: cleanSubject,
            // Plain-text composer → simple HTML body so the email renders line breaks.
            html: `<p>${escapeHtml(text).replace(/\n/g, '<br/>')}</p>`,
          }
        : {}),
    })
    return NextResponse.json(result)
  } catch (err) {
    return crmErrorResponse(err)
  }
}
