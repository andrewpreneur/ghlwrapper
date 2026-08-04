import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/auth/middleware'
import { getGHLClient } from '@/lib/ghl/getClient'

export const runtime = 'nodejs'

// Diagnoses CRM (GoHighLevel) connectivity by exercising a READ and a WRITE
// call separately, so a "reads work but writes fail" situation (almost always a
// missing write scope on the Private Integration Token) is made obvious.
//
// The write test upserts ONE clearly-labeled health-check contact. Upsert is
// idempotent (deduped by email), so repeated runs reuse the same contact rather
// than creating duplicates. Admin-only.
export async function GET(request: NextRequest) {
  const auth = requireRole(request, ['Admin'])
  if (auth instanceof NextResponse) return auth

  const result: {
    read: { ok: boolean; detail: string }
    write: { ok: boolean; status?: number; detail: string }
    verdict: string
  } = {
    read: { ok: false, detail: '' },
    write: { ok: false, detail: '' },
    verdict: '',
  }

  let ghl
  try {
    ghl = await getGHLClient()
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 })
  }

  // ── READ test: fetch the location (same call the status check uses) ──────
  try {
    await ghl.getLocation()
    result.read = { ok: true, detail: 'Read access OK (fetched location).' }
  } catch (e) {
    const status = (e as { status?: number })?.status
    result.read = { ok: false, detail: `Read failed${status ? ` (HTTP ${status})` : ''}: ${(e as Error).message}` }
  }

  // ── WRITE test: upsert a labeled health-check contact ───────────────────
  // Test BOTH an email contact and a phone contact — real contacts often have
  // only a phone, and a bad phone format is the usual reason a push that
  // "passed" for an email contact still fails for a real contact.
  try {
    const emailContact = await ghl.upsertContact({
      firstName: 'Sync',
      lastName: 'Connection Test',
      email: 'healthcheck@simplysaas.test',
    })
    const phoneContact = await ghl.upsertContact({
      firstName: 'Sync',
      lastName: 'Phone Test',
      phone: '(555) 010-0100',
    })
    const emailOk = !!emailContact?.id
    const phoneOk = !!phoneContact?.id
    result.write = {
      ok: emailOk && phoneOk,
      detail: `Email contact: ${emailOk ? `OK (${emailContact.id})` : 'no id returned'}. `
        + `Phone contact: ${phoneOk ? `OK (${phoneContact.id})` : 'no id returned'}.`,
    }
  } catch (e) {
    const status = (e as { status?: number })?.status
    result.write = {
      ok: false,
      status,
      detail: `Write failed${status ? ` (HTTP ${status})` : ''}: ${(e as Error).message}`,
    }
  }

  // ── Verdict ─────────────────────────────────────────────────────────────
  if (result.read.ok && result.write.ok) {
    result.verdict = 'CRM read and write are both working. Pushing to the CRM should succeed.'
  } else if (result.read.ok && !result.write.ok) {
    const scopeLikely = result.write.status === 401 || result.write.status === 403
    result.verdict = scopeLikely
      ? 'Reads work but writes are rejected — your Private Integration Token is missing WRITE scopes. In your CRM → Settings → Private Integrations, edit the token and enable write scopes (Contacts write, Calendars write), then reconnect here.'
      : 'Reads work but the write test failed. See the write detail above for the CRM’s exact reason.'
  } else {
    result.verdict = 'Read failed — the token or Location ID is invalid, or the token has no read access. Reconnect the CRM in Settings.'
  }

  return NextResponse.json(result)
}
