import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth/middleware'
import { processDueRuns } from '@/lib/flows/engine'

export const runtime = 'nodejs'

// Advance any due flow runs. Two callers:
//  1. The FlowTicker client (session cookie) while the app is open.
//  2. An external cron (Authorization: Bearer $CRON_SECRET or ?secret=) so
//     waits resume even when nobody is logged in. Set CRON_SECRET to enable.
function cronAuthorized(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET
  if (!secret) return false
  const header = request.headers.get('authorization') || ''
  const bearer = header.startsWith('Bearer ') ? header.slice(7) : ''
  const query = new URL(request.url).searchParams.get('secret') || ''
  return bearer === secret || query === secret
}

async function tick(request: NextRequest) {
  if (!cronAuthorized(request)) {
    const auth = requireAuth(request)
    if (auth instanceof NextResponse) return auth
  }
  try {
    const processed = await processDueRuns(10)
    return NextResponse.json({ processed })
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 })
  }
}

export async function POST(request: NextRequest) { return tick(request) }
// GET supported for cron services that only make GET requests.
export async function GET(request: NextRequest) { return tick(request) }
