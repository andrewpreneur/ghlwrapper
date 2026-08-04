import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/db/pool'
import { requireAuth } from '@/lib/auth/middleware'
import type { FlowStep } from '@/lib/flows/types'
import { ACTION_META_BY_TYPE } from '@/lib/flows/types'

export const runtime = 'nodejs'

// Recursively validate a steps array (types known, branches well-formed).
function validateSteps(steps: unknown, depth = 0): string | null {
  if (!Array.isArray(steps)) return 'steps must be an array'
  if (depth > 6) return 'flow is nested too deeply'
  for (const s of steps as FlowStep[]) {
    if (!s || typeof s !== 'object') return 'invalid step'
    if (!s.id || typeof s.id !== 'string') return 'step is missing an id'
    if (!ACTION_META_BY_TYPE[s.type]) return `unknown step type: ${String(s.type)}`
    if (s.type === 'condition') {
      const t = validateSteps(s.then ?? [], depth + 1); if (t) return t
      const e = validateSteps(s.else ?? [], depth + 1); if (e) return e
    }
  }
  return null
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = requireAuth(request)
  if (auth instanceof NextResponse) return auth
  const { id } = await params
  const { rows } = await query(`SELECT * FROM flows WHERE id = $1 LIMIT 1`, [id])
  if (!rows[0]) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  return NextResponse.json({ flow: rows[0] })
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = requireAuth(request)
  if (auth instanceof NextResponse) return auth
  const { id } = await params
  try {
    const body = await request.json()
    const sets: string[] = []
    const vals: unknown[] = []
    let i = 1

    if (body.name !== undefined) {
      if (typeof body.name !== 'string' || !body.name.trim()) return NextResponse.json({ error: 'Invalid name' }, { status: 400 })
      sets.push(`name = $${i++}`); vals.push(body.name.trim())
    }
    if (body.status !== undefined) {
      if (!['draft', 'active'].includes(body.status)) return NextResponse.json({ error: 'Invalid status' }, { status: 400 })
      sets.push(`status = $${i++}`); vals.push(body.status)
    }
    if (body.definition !== undefined) {
      const err = validateSteps(body.definition?.steps)
      if (err) return NextResponse.json({ error: err }, { status: 400 })
      sets.push(`definition = $${i++}::jsonb`)
      vals.push(JSON.stringify({ trigger: 'manual', steps: body.definition.steps }))
    }
    if (!sets.length) return NextResponse.json({ error: 'Nothing to update' }, { status: 400 })
    sets.push(`updated_at = NOW()`)
    vals.push(id)

    const { rows } = await query(`UPDATE flows SET ${sets.join(', ')} WHERE id = $${i} RETURNING *`, vals)
    if (!rows[0]) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    return NextResponse.json({ flow: rows[0] })
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 })
  }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = requireAuth(request)
  if (auth instanceof NextResponse) return auth
  const { id } = await params
  await query(`DELETE FROM flows WHERE id = $1`, [id])
  return NextResponse.json({ success: true })
}
