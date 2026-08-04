import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth/middleware'
import { getGHLClient } from '@/lib/ghl/getClient'
import { crmErrorResponse } from '../crmError'

export const runtime = 'nodejs'

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

// POST /api/conversations/send — send an SMS or Email to a contact.
// Body: { type: 'SMS' | 'Email', contactId, message, subject? }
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

  if (type !== 'SMS' && type !== 'Email') {
    return NextResponse.json({ error: 'type must be "SMS" or "Email"' }, { status: 400 })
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
      type,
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
