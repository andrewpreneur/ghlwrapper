import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/db/pool'
import { requireAuth, requireRole } from '@/lib/auth/middleware'

export const runtime = 'nodejs'

async function resolveLocationId(): Promise<string | null> {
  const { getGhlLocationId } = await import('@/lib/ghl/inviteWebhook')
  return getGhlLocationId()
}

// GET /api/crm/links?context=contact&contactId=...&eventId=...
// Returns resolved, ready-to-open CRM deep links for the given context.
export async function GET(request: NextRequest) {
  const auth = requireAuth(request)
  if (auth instanceof NextResponse) return auth

  const { searchParams } = new URL(request.url)
  const context = searchParams.get('context') || 'contact'
  const contactId = searchParams.get('contactId') || ''
  const eventId = searchParams.get('eventId') || ''

  const locationId = await resolveLocationId()
  const { rows } = await query<{ link_key: string; label: string; url_template: string }>(
    `SELECT link_key, label, url_template FROM crm_link_patterns
      WHERE enabled = true AND context IN ($1, 'global') ORDER BY sort_order`,
    [context]
  )

  const links = rows.map((r) => ({
    key: r.link_key,
    label: r.label,
    url: r.url_template
      .replace(/\{LOCATIONID\}/g, locationId || '')
      .replace(/\{CONTACTID\}/g, contactId)
      .replace(/\{EVENTID\}/g, eventId),
  }))

  return NextResponse.json({ connected: !!locationId, location_id: locationId, links })
}

// PATCH /api/crm/links — admin updates a pattern (configurable in Settings)
export async function PATCH(request: NextRequest) {
  const auth = requireRole(request, ['Admin'])
  if (auth instanceof NextResponse) return auth

  const { link_key, url_template, label, enabled } = await request.json() as {
    link_key?: string; url_template?: string; label?: string; enabled?: boolean
  }
  if (!link_key) return NextResponse.json({ error: 'link_key required' }, { status: 400 })

  const sets: string[] = []; const vals: unknown[] = []; let i = 1
  if (url_template !== undefined) { sets.push(`url_template = $${i++}`); vals.push(url_template) }
  if (label !== undefined) { sets.push(`label = $${i++}`); vals.push(label) }
  if (enabled !== undefined) { sets.push(`enabled = $${i++}`); vals.push(enabled) }
  if (sets.length === 0) return NextResponse.json({ error: 'Nothing to update' }, { status: 400 })
  sets.push(`updated_at = NOW()`); vals.push(link_key)

  const { rows } = await query(
    `UPDATE crm_link_patterns SET ${sets.join(', ')} WHERE link_key = $${i} RETURNING *`,
    vals
  )
  if (rows.length === 0) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  return NextResponse.json({ pattern: rows[0] })
}
