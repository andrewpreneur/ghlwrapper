import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/db/pool'
import { partnerKeyValid } from '@/lib/auth/partner'

export const runtime = 'nodejs'

// GET /api/partner/contacts?search=&limit= — list contacts (read data out).
export async function GET(request: NextRequest) {
  if (!partnerKeyValid(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const { searchParams } = new URL(request.url)
    const search = searchParams.get('search')?.trim()
    const limit = Math.min(Number(searchParams.get('limit') || 100), 500)

    const params: unknown[] = []
    let sql = `SELECT id, first_name, last_name, email, primary_phone, ghl_contact_id, clinic_id, status, created_at
                 FROM contacts WHERE deleted_at IS NULL`
    if (search) {
      params.push(`%${search}%`)
      sql += ` AND (first_name ILIKE $1 OR last_name ILIKE $1 OR email ILIKE $1)`
    }
    params.push(limit)
    sql += ` ORDER BY created_at DESC LIMIT $${params.length}`

    const { rows } = await query(sql, params)
    return NextResponse.json({ contacts: rows })
  } catch (err: unknown) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 })
  }
}
