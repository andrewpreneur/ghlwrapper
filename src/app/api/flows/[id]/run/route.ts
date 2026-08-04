import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/db/pool'
import { requireAuth } from '@/lib/auth/middleware'
import { processDueRuns } from '@/lib/flows/engine'

export const runtime = 'nodejs'

// POST /api/flows/[id]/run { contactIds: string[] } — manual trigger.
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = requireAuth(request)
  if (auth instanceof NextResponse) return auth
  const { id } = await params
  try {
    const { contactIds } = await request.json()
    if (!Array.isArray(contactIds) || contactIds.length === 0) {
      return NextResponse.json({ error: 'Pick at least one contact' }, { status: 400 })
    }
    if (contactIds.length > 100) {
      return NextResponse.json({ error: 'Max 100 contacts per run' }, { status: 400 })
    }

    const { rows: flowRows } = await query<{ id: string; clinic_id: string | null; definition: { steps: unknown[] } }>(
      `SELECT id, clinic_id, definition FROM flows WHERE id = $1 LIMIT 1`, [id]
    )
    const flow = flowRows[0]
    if (!flow) return NextResponse.json({ error: 'Flow not found' }, { status: 404 })
    if (!flow.definition?.steps?.length) return NextResponse.json({ error: 'Flow has no steps yet' }, { status: 400 })

    // Only CRM-linked, non-deleted contacts can run.
    const { rows: contacts } = await query<{ id: string }>(
      `SELECT id FROM contacts WHERE id = ANY($1::uuid[]) AND deleted_at IS NULL AND ghl_contact_id IS NOT NULL`,
      [contactIds]
    )
    if (!contacts.length) return NextResponse.json({ error: 'None of those contacts are CRM-linked' }, { status: 400 })

    // Skip contacts already actively running THIS flow.
    const { rows: created } = await query(
      `INSERT INTO flow_runs (flow_id, clinic_id, contact_id)
       SELECT $1, $2, c.id FROM unnest($3::uuid[]) AS c(id)
        WHERE NOT EXISTS (
          SELECT 1 FROM flow_runs r WHERE r.flow_id = $1 AND r.contact_id = c.id AND r.status = 'running'
        )
       RETURNING id`,
      [id, flow.clinic_id, contacts.map((c) => c.id)]
    )

    // Kick execution immediately (first steps run now; waits park the run).
    const processed = await processDueRuns(Math.min(created.length, 25))

    return NextResponse.json({
      started: created.length,
      skipped: contactIds.length - created.length,
      processed,
    })
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 })
  }
}
