import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/db/pool'
import { requireAuth } from '@/lib/auth/middleware'
import { getActiveClinicId } from '@/lib/clinics/context'

export const runtime = 'nodejs'

// GET /api/flows — flows for the active location, with run counts.
export async function GET(request: NextRequest) {
  const auth = requireAuth(request)
  if (auth instanceof NextResponse) return auth
  try {
    const cid = await getActiveClinicId()
    const { rows: flows } = await query(
      `SELECT f.id, f.name, f.status, f.definition, f.created_at, f.updated_at,
              (SELECT COUNT(*)::int FROM flow_runs r WHERE r.flow_id = f.id) AS total_runs,
              (SELECT COUNT(*)::int FROM flow_runs r WHERE r.flow_id = f.id AND r.status = 'running') AS active_runs
         FROM flows f
        WHERE f.clinic_id IS NOT DISTINCT FROM $1
        ORDER BY f.updated_at DESC`,
      [cid]
    )
    return NextResponse.json({ flows })
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 })
  }
}

// POST /api/flows — create a flow.
export async function POST(request: NextRequest) {
  const auth = requireAuth(request)
  if (auth instanceof NextResponse) return auth
  try {
    const { name } = await request.json()
    if (!name || typeof name !== 'string' || !name.trim()) {
      return NextResponse.json({ error: 'Flow name is required' }, { status: 400 })
    }
    const cid = await getActiveClinicId()
    const { rows } = await query(
      `INSERT INTO flows (clinic_id, name, created_by) VALUES ($1, $2, $3) RETURNING *`,
      [cid, name.trim(), auth.id]
    )
    return NextResponse.json({ flow: rows[0] })
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 })
  }
}
