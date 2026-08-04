import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/db/pool'
import { requireAuth } from '@/lib/auth/middleware'
import { getActiveClinicScope, getClinicContext } from '@/lib/clinics/context'
import { buildFilterSql, type ContactFilter } from '@/lib/contacts/filters'

export const runtime = 'nodejs'

const PAGE_SIZES = [20, 50, 100]

export async function GET(request: NextRequest) {
  try {
    const auth = requireAuth(request)
    if (auth instanceof NextResponse) return auth

    const { searchParams } = new URL(request.url)
    const search = searchParams.get('search')?.trim()
    const status = searchParams.get('status')?.trim() // 'Active' | 'Inactive'
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1)
    const reqSize = parseInt(searchParams.get('pageSize') || '20', 10) || 20
    const pageSize = PAGE_SIZES.includes(reqSize) ? reqSize : 20

    let filters: ContactFilter[] = []
    const filtersRaw = searchParams.get('filters')
    if (filtersRaw) {
      try { const p = JSON.parse(filtersRaw); if (Array.isArray(p)) filters = p } catch { /* ignore */ }
    }

    // Location scoping — same rule as the SSR page.
    const clinicId = await getActiveClinicScope(auth.role, auth.email)

    const conditions = ['p.deleted_at IS NULL']
    const params: unknown[] = []
    let idx = 1

    if (clinicId) { conditions.push(`p.clinic_id = $${idx}`); params.push(clinicId); idx++ }

    if (search) {
      conditions.push(`(p.first_name ILIKE $${idx} OR p.last_name ILIKE $${idx} OR p.email ILIKE $${idx} OR p.primary_phone ILIKE $${idx})`)
      params.push(`%${search}%`); idx++
    }
    if (status === 'Active' || status === 'Inactive') {
      conditions.push(`p.status = $${idx}`); params.push(status); idx++
    }

    // Advanced saved-list / builder filters.
    const built = buildFilterSql(filters, idx)
    if (built.clause) { conditions.push(built.clause); params.push(...built.params); idx += built.params.length }

    const where = conditions.join(' AND ')

    const { rows: countRows } = await query<{ count: string }>(
      `SELECT COUNT(*)::int AS count FROM contacts p WHERE ${where}`,
      params
    )
    const total = Number(countRows[0]?.count || 0)

    const offset = (page - 1) * pageSize
    const { rows: contacts } = await query(
      `SELECT p.* FROM contacts p WHERE ${where}
       ORDER BY p.last_name ASC, p.first_name ASC
       LIMIT $${idx} OFFSET $${idx + 1}`,
      [...params, pageSize, offset]
    )

    return NextResponse.json({ contacts, total, page, pageSize })
  } catch (error: unknown) {
    return NextResponse.json({ error: (error as Error).message }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = requireAuth(request)
    if (auth instanceof NextResponse) return auth

    const body = await request.json()
    const { first_name, last_name, date_of_birth, email, primary_phone, preferred_contact_method } = body

    if (!first_name || !last_name) {
      return NextResponse.json({ error: 'First and last name are required' }, { status: 400 })
    }

    // Assign the new contact to the clinic currently in context (selected clinic
    // in Director View, primary clinic otherwise) so it appears under that clinic.
    const { activeClinic } = await getClinicContext(auth.role, auth.email)

    const { rows } = await query(
      `INSERT INTO contacts
         (first_name, last_name, date_of_birth, email, primary_phone, preferred_contact_method, clinic_id, status, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'Active', NOW(), NOW())
       RETURNING *`,
      [
        first_name,
        last_name,
        date_of_birth || null,
        email || null,
        primary_phone || null,
        preferred_contact_method || 'SMS',
        activeClinic?.id || null,
      ]
    )
    const contact = rows[0]

    // Push the contact to the CRM as a contact (non-fatal to contact creation,
    // but the reason for any failure is surfaced to the caller instead of being
    // silently swallowed — so staff can see WHY a contact wasn't created).
    let crm_warning: string | null = null
    if (!email && !primary_phone) {
      // GHL can't create a contact with neither an email nor a phone.
      crm_warning = 'No CRM contact created — add an email or phone number to link this contact to the CRM.'
    } else try {
      const { getGHLClient } = await import('@/lib/ghl/getClient')
      const ghl = await getGHLClient()
      const ghlContact = await ghl.upsertContact({
        firstName: first_name,
        lastName: last_name,
        email: email || undefined,
        phone: primary_phone || undefined,
      })
      if (ghlContact?.id) {
        await query(`UPDATE contacts SET ghl_contact_id = $1 WHERE id = $2`, [ghlContact.id, contact.id])
        contact.ghl_contact_id = ghlContact.id
      } else {
        console.error('[contacts] CRM upsert returned no contact id. Response:', JSON.stringify(ghlContact))
        crm_warning = 'CRM did not return a contact ID — contact saved but not linked.'
      }
    } catch (ghlErr) {
      const status = (ghlErr as { status?: number })?.status
      const detail = (ghlErr as Error)?.message || 'Unknown error'
      // Full detail (incl. CRM response body) goes to the server log for debugging.
      console.error('[contacts] CRM contact push failed:', status ?? '-', detail, (ghlErr as { data?: unknown })?.data)
      crm_warning = status
        ? `CRM contact not created (HTTP ${status}): ${detail}`
        : `CRM contact not created: ${detail}`
    }

    return NextResponse.json({ contact, crm_warning })
  } catch (error: unknown) {
    return NextResponse.json({ error: (error as Error).message }, { status: 500 })
  }
}
