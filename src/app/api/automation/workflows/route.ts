import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth/middleware'
import { getGHLClient } from '@/lib/ghl/getClient'

export const runtime = 'nodejs'

// GET /api/automation/workflows — list the CRM workflows for the active location.
export async function GET(request: NextRequest) {
  const auth = requireAuth(request)
  if (auth instanceof NextResponse) return auth

  try {
    const ghl = await getGHLClient()
    const workflows = await ghl.getWorkflows()
    return NextResponse.json({ workflows })
  } catch (e: unknown) {
    const message = (e as Error)?.message || 'Could not load workflows'
    // getGHLClient throws a plain Error when the location has no CRM connection.
    const notConnected = /not connected|credentials incomplete/i.test(message)
    if (notConnected) {
      return NextResponse.json({ error: message, notConnected: true }, { status: 400 })
    }
    const status = (e as { status?: number })?.status
    console.error('[automation/workflows] list failed:', status ?? '-', message)
    return NextResponse.json({ error: message }, { status: status && status >= 400 && status < 500 ? status : 500 })
  }
}
