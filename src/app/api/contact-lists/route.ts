import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/db/pool'
import { requireAuth } from '@/lib/auth/middleware'
import { getActiveClinicScope } from '@/lib/clinics/context'

export const runtime = 'nodejs'

let ensured: Promise<void> | null = null
function ensureContactLists(): Promise<void> {
  if (!ensured) {
    ensured = (async () => {
      await query(`
        CREATE TABLE IF NOT EXISTS contact_lists (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id UUID NOT NULL,
          clinic_id UUID,
          name TEXT NOT NULL,
          filters JSONB NOT NULL DEFAULT '[]'::jsonb,
          created_at TIMESTAMPTZ DEFAULT NOW()
        )
      `)
      await query(`CREATE INDEX IF NOT EXISTS contact_lists_user_idx ON contact_lists (user_id)`)
    })().catch((e) => { ensured = null; throw e })
  }
  return ensured
}

// GET — saved Contact Lists for this user in the active location.
export async function GET(request: NextRequest) {
  const auth = requireAuth(request)
  if (auth instanceof NextResponse) return auth
  await ensureContactLists()
  const cid = await getActiveClinicScope(auth.role, auth.email)
  const { rows } = await query(
    `SELECT id, name, filters FROM contact_lists
      WHERE user_id = $1 AND clinic_id IS NOT DISTINCT FROM $2
      ORDER BY name ASC`,
    [auth.id, cid]
  )
  return NextResponse.json({ lists: rows })
}

// POST — create a list. Body: { name, filters: [] }
export async function POST(request: NextRequest) {
  const auth = requireAuth(request)
  if (auth instanceof NextResponse) return auth
  await ensureContactLists()
  const body = await request.json().catch(() => ({}))
  const name = String(body.name || '').trim()
  if (!name) return NextResponse.json({ error: 'Name required' }, { status: 400 })
  const filters = Array.isArray(body.filters) ? body.filters : []
  const cid = await getActiveClinicScope(auth.role, auth.email)
  const { rows } = await query(
    `INSERT INTO contact_lists (user_id, clinic_id, name, filters)
     VALUES ($1, $2, $3, $4::jsonb) RETURNING id, name, filters`,
    [auth.id, cid, name, JSON.stringify(filters)]
  )
  return NextResponse.json({ list: rows[0] })
}

// DELETE ?id= — remove one of the user's lists.
export async function DELETE(request: NextRequest) {
  const auth = requireAuth(request)
  if (auth instanceof NextResponse) return auth
  await ensureContactLists()
  const id = new URL(request.url).searchParams.get('id')
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 })
  await query(`DELETE FROM contact_lists WHERE id = $1 AND user_id = $2`, [id, auth.id])
  return NextResponse.json({ success: true })
}
