import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/db/pool'
import { requireRole } from '@/lib/auth/middleware'
import { createUser, CreateUserError } from '@/lib/auth/users'
import { fireInviteWebhook, getGhlLocationId } from '@/lib/ghl/inviteWebhook'

export const runtime = 'nodejs'

const MAX_INVITEES = 200

interface Invitee { email: string; name: string; first_name: string; last_name: string }

// Parse a pasted list. One entry per line; each may be a bare email or include a
// name in any common shape: "Jane Smith, jane@x.com", "Jane Smith <jane@x.com>",
// "jane@x.com". Comma/semicolon-separated emails on one line are also accepted
// (as name-less entries). Dedupes by email.
function parseInvitees(raw: string): { invitees: Invitee[]; skipped: string[] } {
  const emailRe = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g
  const invitees: Invitee[] = []
  const skipped: string[] = []
  const seen = new Set<string>()

  for (const line of (raw || '').split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed) continue
    const emails = trimmed.match(emailRe)
    if (!emails || emails.length === 0) { skipped.push(trimmed); continue }
    for (const email of emails) {
      const e = email.toLowerCase()
      if (seen.has(e)) continue
      seen.add(e)
      let name = emails.length === 1 ? trimmed.replace(email, '') : ''
      name = name.replace(/[<>,;|"']/g, ' ').replace(/\s+/g, ' ').trim()
      const parts = name ? name.split(' ') : []
      invitees.push({ email: e, name, first_name: parts[0] || '', last_name: parts.slice(1).join(' ') })
    }
  }
  return { invitees, skipped }
}

// POST /api/users/bulk-invite  { raw, clinic_id, role? }
// Creates each parsed person as an app user AND fires the GHL invite webhook
// (with the selected location) so they exist in the app and get invited via the CRM.
export async function POST(request: NextRequest) {
  const auth = requireRole(request, ['Admin'])
  if (auth instanceof NextResponse) return auth

  try {
    const { raw, clinic_id, role } = await request.json() as {
      raw?: string; clinic_id?: string; role?: string
    }
    if (!raw || !raw.trim()) {
      return NextResponse.json({ error: 'Paste at least one email address.' }, { status: 400 })
    }

    const { invitees, skipped } = parseInvitees(raw)
    if (invitees.length === 0) {
      return NextResponse.json({ error: 'No valid email addresses found.', skipped }, { status: 400 })
    }
    if (invitees.length > MAX_INVITEES) {
      return NextResponse.json({ error: `Too many at once (${invitees.length}). Limit is ${MAX_INVITEES} per batch.` }, { status: 400 })
    }

    let clinic: { id: string; name: string } | null = null
    if (clinic_id) {
      const { rows } = await query<{ id: string; name: string }>(`SELECT id, name FROM clinics WHERE id = $1`, [clinic_id])
      if (!rows[0]) return NextResponse.json({ error: 'Selected location not found.' }, { status: 400 })
      clinic = rows[0]
    }
    const ghlLocationId = await getGhlLocationId()
    const roleFinal = role || 'Staff'

    // Create app users + fire the invite webhook, a few at a time (argon2 is
    // CPU-heavy, so avoid hashing hundreds in parallel).
    const created: string[] = []
    const existing: string[] = []
    const errors: { email: string; error: string }[] = []
    const webhookFailed: string[] = []

    const chunk = 5
    for (let i = 0; i < invitees.length; i += chunk) {
      const batch = invitees.slice(i, i + chunk)
      await Promise.all(batch.map(async (inv) => {
        try {
          const user = await createUser({
            email: inv.email,
            full_name: inv.name || null,
            role: roleFinal,
            clinic_id: clinic?.id || null,
          })
          const wh = await fireInviteWebhook({
            email: inv.email,
            name: inv.name || undefined,
            first_name: inv.first_name || undefined,
            last_name: inv.last_name || undefined,
            role: roleFinal,
            password: user.password,
            clinic_id: clinic?.id || null,
            clinic_name: clinic?.name || null,
            ghl_location_id: ghlLocationId,
          })
          created.push(inv.email)
          if (!wh.ok) webhookFailed.push(inv.email)
        } catch (e) {
          if (e instanceof CreateUserError && e.status === 409) existing.push(inv.email)
          else errors.push({ email: inv.email, error: (e as Error).message })
        }
      }))
    }

    await query(
      `INSERT INTO audit_logs (user_id, action, resource_type, new_value)
       VALUES ($1, 'BULK_INVITE_SENT', 'users', $2)`,
      [auth.id, JSON.stringify({ created: created.length, existing: existing.length, errors: errors.length, webhook_failed: webhookFailed.length, clinic: clinic?.name || null, role: roleFinal })]
    ).catch(() => {})

    return NextResponse.json({
      success: true,
      created: created.length,
      total: invitees.length,
      existing,
      errors,
      webhook_failed: webhookFailed,
      skipped,
      clinic: clinic?.name || null,
    })
  } catch (err: unknown) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 })
  }
}
