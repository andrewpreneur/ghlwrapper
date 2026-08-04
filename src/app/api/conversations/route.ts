import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth/middleware'
import { getGHLClient } from '@/lib/ghl/getClient'
import { crmErrorResponse } from './crmError'

export const runtime = 'nodejs'

// GET /api/conversations — list conversations for the active location.
// Query params: search (free-text query), contactId (scope to one contact).
export async function GET(request: NextRequest) {
  const auth = requireAuth(request)
  if (auth instanceof NextResponse) return auth

  const { searchParams } = new URL(request.url)
  const search = searchParams.get('search')?.trim()
  const contactId = searchParams.get('contactId')?.trim()

  try {
    const ghl = await getGHLClient()
    const { conversations, total } = await ghl.searchConversations({
      ...(search ? { query: search } : {}),
      ...(contactId ? { contactId } : {}),
      limit: 100,
      sortBy: 'last_message_date',
      sort: 'desc',
    })
    return NextResponse.json({ conversations, total })
  } catch (err) {
    return crmErrorResponse(err)
  }
}
