import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth/middleware'
import { processDueRuns } from '@/lib/flows/engine'

export const runtime = 'nodejs'

// POST /api/flows/tick — advance any due flow runs (called by the FlowTicker
// client on an interval; waits become due when next_run_at passes).
export async function POST(request: NextRequest) {
  const auth = requireAuth(request)
  if (auth instanceof NextResponse) return auth
  try {
    const processed = await processDueRuns(10)
    return NextResponse.json({ processed })
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 })
  }
}
