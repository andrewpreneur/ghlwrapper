import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/db/pool'
import { requireAuth } from '@/lib/auth/middleware'

export const runtime = 'nodejs'

// GET /api/flows/[id]/runs — recent runs with their step logs.
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = requireAuth(request)
  if (auth instanceof NextResponse) return auth
  const { id } = await params
  try {
    const { rows: runs } = await query(
      `SELECT r.id, r.status, r.error, r.started_at, r.finished_at, r.next_run_at,
              c.first_name, c.last_name, c.email
         FROM flow_runs r
         LEFT JOIN contacts c ON c.id = r.contact_id
        WHERE r.flow_id = $1
        ORDER BY r.started_at DESC
        LIMIT 50`,
      [id]
    )
    const runIds = runs.map((r: { id: string }) => r.id)
    let logs: Record<string, unknown>[] = []
    if (runIds.length) {
      const res = await query(
        `SELECT run_id, step_id, action, status, detail, created_at
           FROM flow_run_logs WHERE run_id = ANY($1::uuid[]) ORDER BY created_at`,
        [runIds]
      )
      logs = res.rows
    }
    return NextResponse.json({ runs, logs })
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 })
  }
}
