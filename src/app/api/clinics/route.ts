import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/db/pool'
import { getAuthUser } from '@/lib/auth/middleware'
import { isSuperAdmin } from '@/lib/clinics/context'

export const runtime = 'nodejs'

// Authorize either the platform super-admin session OR the partner API key
// (for programmatic clinic management by the platform owner / integrators).
function authorize(request: NextRequest): { ok: true; via: string } | { ok: false; res: NextResponse } {
  const apiKey = request.headers.get('x-api-key')
  if (apiKey && apiKey === process.env.PARTNER_API_KEY) return { ok: true, via: 'partner_api_key' }
  const user = getAuthUser(request)
  if (user && isSuperAdmin(user.email)) return { ok: true, via: 'super_admin_session' }
  return { ok: false, res: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
}

// GET /api/clinics — list all clinics (switcher + dashboard)
export async function GET(request: NextRequest) {
  const a = authorize(request)
  if (!a.ok) return a.res

  const { rows } = await query(
    `SELECT c.id, c.name, c.city, c.state, c.zip, c.email, c.phone, c.address_street,
            c.director_name, c.director_email, c.revenue_goal, c.status, c.is_primary,
            (SELECT count(*) FROM contacts p WHERE p.clinic_id = c.id AND p.deleted_at IS NULL)::int AS contact_count,
            COALESCE((SELECT SUM(pay.amount) FROM payments pay
                        JOIN contacts p2 ON p2.id = pay.contact_id
                       WHERE p2.clinic_id = c.id), 0)::numeric AS total_revenue
       FROM clinics c
      ORDER BY c.is_primary DESC, c.name`
  )
  return NextResponse.json({ clinics: rows })
}

// POST /api/clinics — create a clinic (Admin session OR x-api-key partner key)
export async function POST(request: NextRequest) {
  const a = authorize(request)
  if (!a.ok) return a.res

  let body: Record<string, unknown>
  try { body = await request.json() } catch { return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 }) }

  const name = (body.name as string)?.trim()
  if (!name) return NextResponse.json({ error: 'name is required' }, { status: 400 })

  const { rows } = await query(
    `INSERT INTO clinics
       (name, email, phone, address_street, city, state, zip, director_name, director_email, revenue_goal, status, is_primary)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'active', FALSE)
     RETURNING *`,
    [
      name,
      (body.email as string) || null,
      (body.phone as string) || null,
      (body.address_street as string) || null,
      (body.city as string) || null,
      (body.state as string) || null,
      (body.zip as string) || null,
      (body.director_name as string) || null,
      (body.director_email as string) || null,
      body.revenue_goal != null ? Number(body.revenue_goal) : null,
    ]
  )

  // NOTE: when director_email is present, a future enhancement will send an app
  // invite here. Captured now; not yet dispatched.
  return NextResponse.json({ clinic: rows[0], created_via: a.via }, { status: 201 })
}
