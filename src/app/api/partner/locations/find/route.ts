import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/db/pool'
import { partnerKeyValid } from '@/lib/auth/partner'
import { readJsonBody } from '@/lib/http/body'

export const runtime = 'nodejs'

// POST /api/partner/locations/find — resolve a location by name via the request
// BODY (for dynamic/body-driven callers).
// Body: { name?: string (exact, case-insensitive) | search?: string (partial) }
export async function POST(request: NextRequest) {
  if (!partnerKeyValid(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const { obj: b, keys } = await readJsonBody(request)
    const name = typeof b.name === 'string' ? b.name.trim() : ''
    const search = typeof b.search === 'string' ? b.search.trim() : ''
    if (!name && !search) {
      return NextResponse.json(
        { error: 'Provide "name" (exact) or "search" (partial) in the body', received_keys: keys },
        { status: 400 }
      )
    }

    const params: unknown[] = []
    let where: string
    if (name) { params.push(name); where = 'WHERE LOWER(name) = LOWER($1)' }
    else { params.push(`%${search}%`); where = 'WHERE name ILIKE $1' }

    const { rows } = await query(
      `SELECT id, name, city, state, email, phone, is_primary, revenue_goal, status, created_at
         FROM clinics ${where} ORDER BY is_primary DESC, name`,
      params
    )
    return NextResponse.json({ locations: rows, location: rows.length === 1 ? rows[0] : null })
  } catch (err: unknown) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 })
  }
}
