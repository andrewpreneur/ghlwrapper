import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/db/pool'
import { partnerKeyValid } from '@/lib/auth/partner'
import { readJsonBody } from '@/lib/http/body'

export const runtime = 'nodejs'

// POST /api/partner/locations — create a clinic/location.
// Body: { name*, city?, state?, email?, phone?, address_street?, zip?,
//         director_name?, director_email?, revenue_goal?, is_primary? }
export async function POST(request: NextRequest) {
  if (!partnerKeyValid(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const { obj: b, keys } = await readJsonBody(request)
    const name = (b.name ?? b.location_name ?? b.clinic_name) as string | undefined
    if (!name || !String(name).trim()) {
      return NextResponse.json(
        { error: 'name is required', received_keys: keys, hint: 'Send a JSON body like {"name":"Downtown Med Spa"} with Content-Type: application/json (not a stringified JSON).' },
        { status: 400 }
      )
    }

    // Only one clinic may be primary — clear others if this one is flagged.
    if (b.is_primary) {
      await query(`UPDATE clinics SET is_primary = FALSE WHERE is_primary = TRUE`)
    }

    const { rows } = await query(
      `INSERT INTO clinics
         (name, city, state, email, phone, address_street, zip, director_name, director_email, revenue_goal, is_primary, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'active')
       RETURNING *`,
      [
        String(name).trim(), b.city || null, b.state || null, b.email || null, b.phone || null,
        b.address_street || null, b.zip || null, b.director_name || null, b.director_email || null,
        b.revenue_goal != null ? Number(b.revenue_goal) : null, !!b.is_primary,
      ]
    )

    await query(
      `INSERT INTO audit_logs (user_id, action, resource_type, resource_id, new_value)
       VALUES (NULL, 'PARTNER_LOCATION_CREATED', 'clinics', $1, $2)`,
      [rows[0].id, JSON.stringify({ name: rows[0].name, via: 'partner_api' })]
    ).catch(() => {})

    return NextResponse.json({ success: true, location: rows[0] })
  } catch (err: unknown) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 })
  }
}

// GET /api/partner/locations — list clinics (read data out).
// Optional filters:
//   ?name=<exact name>   → case-insensitive exact match (to resolve a name → id)
//   ?search=<partial>    → partial name match
export async function GET(request: NextRequest) {
  if (!partnerKeyValid(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const { searchParams } = new URL(request.url)
    const name = searchParams.get('name')?.trim()
    const search = searchParams.get('search')?.trim()

    const params: unknown[] = []
    let where = ''
    if (name) { params.push(name); where = 'WHERE LOWER(name) = LOWER($1)' }
    else if (search) { params.push(`%${search}%`); where = 'WHERE name ILIKE $1' }

    const { rows } = await query(
      `SELECT id, name, city, state, email, phone, is_primary, revenue_goal, status, created_at
         FROM clinics ${where} ORDER BY is_primary DESC, name`,
      params
    )
    // Convenience: when a single location matches, also return it as `location`.
    return NextResponse.json({ locations: rows, location: rows.length === 1 ? rows[0] : null })
  } catch (err: unknown) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 })
  }
}
