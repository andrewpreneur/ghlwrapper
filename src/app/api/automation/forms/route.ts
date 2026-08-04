import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth/middleware'
import { getGHLClient } from '@/lib/ghl/getClient'

export const runtime = 'nodejs'

// GET /api/automation/forms — list the CRM forms for the active location.
export async function GET(request: NextRequest) {
  const auth = requireAuth(request)
  if (auth instanceof NextResponse) return auth

  try {
    const { searchParams } = new URL(request.url)
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get('limit') || '100', 10) || 100))
    const skip = Math.max(0, parseInt(searchParams.get('skip') || '0', 10) || 0)

    const ghl = await getGHLClient()
    const { forms, total } = await ghl.getForms({ limit, skip })
    return NextResponse.json({ forms, total })
  } catch (e: unknown) {
    const message = (e as Error)?.message || 'Could not load forms'
    const notConnected = /not connected|credentials incomplete/i.test(message)
    if (notConnected) {
      return NextResponse.json({ error: message, notConnected: true }, { status: 400 })
    }
    const status = (e as { status?: number })?.status
    console.error('[automation/forms] list failed:', status ?? '-', message)
    return NextResponse.json({ error: message }, { status: status && status >= 400 && status < 500 ? status : 500 })
  }
}
