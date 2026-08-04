import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth/middleware'
import { getGHLClient } from '@/lib/ghl/getClient'
import { crmErrorResponse } from '../../crmError'

export const runtime = 'nodejs'

type RawMessage = Record<string, unknown>

// GET /api/conversations/[id]/messages — the full thread for one conversation,
// normalized to a flat array sorted oldest → newest (ready to render).
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = requireAuth(request)
  if (auth instanceof NextResponse) return auth

  const { id } = await params
  if (!id) {
    return NextResponse.json({ error: 'Conversation id is required' }, { status: 400 })
  }

  try {
    const ghl = await getGHLClient()
    const raw = await ghl.getConversationMessages(id)

    // The CRM sometimes nests the array: { messages: { messages: [...], nextPage } }.
    // The client returns `data.messages`, so unwrap one more level if needed.
    const messages: RawMessage[] = Array.isArray(raw)
      ? (raw as RawMessage[])
      : Array.isArray((raw as { messages?: unknown })?.messages)
        ? ((raw as { messages: RawMessage[] }).messages)
        : []

    // Newest-first from the CRM — flip to chronological order for the thread view.
    const ts = (m: RawMessage) => {
      const v = m.dateAdded
      const t = typeof v === 'number' ? v : Date.parse(String(v ?? ''))
      return Number.isFinite(t) ? t : 0
    }
    messages.sort((a, b) => ts(a) - ts(b))

    return NextResponse.json({ messages })
  } catch (err) {
    return crmErrorResponse(err)
  }
}
