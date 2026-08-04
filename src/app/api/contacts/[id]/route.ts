import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/db/pool'
import { requireAuth } from '@/lib/auth/middleware'
import { getGHLClient } from '@/lib/ghl/getClient'

export const runtime = 'nodejs'

// Whitelisted, updatable contact columns (prevents arbitrary column writes).
const CONTACT_UPDATABLE = new Set([
  'first_name', 'last_name', 'date_of_birth', 'email', 'primary_phone', 'alternate_phone',
  'address_street', 'address_city', 'address_state', 'address_zip', 'address_country',
  'preferred_contact_method', 'timezone', 'status', 'tags',
])

// Columns typed as DATE / UUID in Postgres — an empty string "" is not valid
// input for these, so a cleared form field must become NULL, not "".
const NULLABLE_ON_EMPTY = new Set([
  'date_of_birth',
])

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const auth = requireAuth(request)
    if (auth instanceof NextResponse) return auth

    const body = await request.json()
    // Never allow overwriting ghl_contact_id / id / created_at via this endpoint.
    const { ghl_contact_id: _g, id: _i, created_at: _c, ...rest } = body

    const cols: string[] = []
    const vals: unknown[] = []
    for (const [key, value] of Object.entries(rest)) {
      if (!CONTACT_UPDATABLE.has(key)) continue
      // A cleared date/UUID field arrives as "" — store NULL instead so Postgres
      // doesn't reject it ("invalid input syntax for type date: \"\"").
      const coerced = value === '' && NULLABLE_ON_EMPTY.has(key) ? null : value
      vals.push(coerced)
      cols.push(`${key} = $${vals.length}`)
    }

    if (cols.length === 0) {
      return NextResponse.json({ error: 'No updatable fields provided' }, { status: 400 })
    }

    vals.push(id)
    const { rows } = await query(
      `UPDATE contacts SET ${cols.join(', ')}, updated_at = NOW()
       WHERE id = $${vals.length}
       RETURNING *`,
      vals
    )
    const data = rows[0]
    if (!data) return NextResponse.json({ error: 'Contact not found' }, { status: 404 })

    // Sync to GHL if linked
    if (data.ghl_contact_id) {
      try {
        const ghl = await getGHLClient()
        await ghl.updateContact(data.ghl_contact_id, {
          firstName: data.first_name,
          lastName: data.last_name,
          email: data.email,
          phone: data.primary_phone,
        })
      } catch {
        /* Non-fatal */
      }
    }

    try {
      await query(
        `INSERT INTO audit_logs (user_id, action, resource_type, resource_id, new_value)
         VALUES ($1, 'UPDATE', 'contacts', $2, $3)`,
        [auth.id, id, JSON.stringify(rest)]
      )
    } catch {
      /* Non-fatal */
    }

    return NextResponse.json({ contact: data })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Update failed'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const auth = requireAuth(request)
    if (auth instanceof NextResponse) return auth

    await query(
      `UPDATE contacts
          SET status = 'Inactive', deleted_at = NOW(), deleted_by = $2
        WHERE id = $1`,
      [id, auth.id]
    )

    try {
      await query(
        `INSERT INTO audit_logs (user_id, action, resource_type, resource_id)
         VALUES ($1, 'SOFT_DELETE', 'contacts', $2)`,
        [auth.id, id]
      )
    } catch {
      /* Non-fatal */
    }

    return NextResponse.json({ success: true })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Delete failed'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
