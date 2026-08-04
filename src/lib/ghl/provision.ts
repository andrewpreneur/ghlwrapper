import 'server-only'
import { query } from '@/lib/db/pool'
import { encryptToken } from './token'
import { GHLClient } from './client'
import { getGHLClient } from './getClient'

// Connect (or reconnect) the CRM. Validates the token + location by fetching the
// location, encrypts the token, and upserts the single GoHighLevel config row.
// Shared by the in-app Settings connect and the partner API.
export async function connectGhl(params: { token: string; locationId: string; userId?: string | null; clinicId?: string | null }) {
  const { token, locationId, userId } = params
  if (!token || !locationId) throw new Error('token and location_id are required')

  const client = new GHLClient({ token, locationId })
  let profile
  try {
    profile = await client.getLocation()
  } catch {
    throw new Error('Invalid token or Location ID. Verify both in your CRM → Private Integrations.')
  }

  const { ensurePerLocationConfig, getActiveClinicId } = await import('@/lib/clinics/context')
  await ensurePerLocationConfig()
  const clinicId = params.clinicId ?? await getActiveClinicId()

  const encrypted = encryptToken(token)
  const { rows: existRows } = await query<{ id: string }>(
    `SELECT id FROM integrations_config WHERE integration_name = 'GoHighLevel' AND clinic_id = $1 LIMIT 1`,
    [clinicId]
  )
  if (existRows[0]) {
    await query(
      `UPDATE integrations_config
          SET api_key = $1, status = 'connected', config_data = $2::jsonb, updated_at = NOW()
        WHERE id = $3`,
      [encrypted, JSON.stringify({ locationId, environment: 'production' }), existRows[0].id]
    )
  } else {
    await query(
      `INSERT INTO integrations_config (user_id, integration_name, api_key, status, config_data, clinic_id, updated_at)
       VALUES ($1, 'GoHighLevel', $2, 'connected', $3::jsonb, $4, NOW())`,
      [userId || null, encrypted, JSON.stringify({ locationId, environment: 'production' }), clinicId]
    )
  }

  return { profile }
}

// Import & dedupe CRM contacts into contacts. Returns counts. Shared by the
// in-app "Sync Now" and the partner API.
export async function syncGhlContacts(): Promise<{
  created: number; updated: number; restored: number; archived: number; failed: number; total: number; complete: boolean
}> {
  const ghl = await getGHLClient()

  // ── Step 1: Deduplicate by ghl_contact_id ────────────────────
  const { rows: ghlLinked } = await query<{ id: string; ghl_contact_id: string }>(
    `SELECT id, ghl_contact_id, created_at FROM contacts
      WHERE ghl_contact_id IS NOT NULL AND deleted_at IS NULL
      ORDER BY created_at ASC`
  )
  if (ghlLinked.length > 0) {
    const seenGhl = new Map<string, string>()
    const dupeIds: string[] = []
    for (const p of ghlLinked) {
      if (!p.ghl_contact_id) continue
      if (seenGhl.has(p.ghl_contact_id)) dupeIds.push(p.id)
      else seenGhl.set(p.ghl_contact_id, p.id)
    }
    if (dupeIds.length > 0) {
      await query(
        `UPDATE contacts SET deleted_at = NOW(), ghl_contact_id = NULL WHERE id = ANY($1::uuid[])`,
        [dupeIds]
      )
    }
  }

  // ── Step 2: Deduplicate by email ─────────────────────────────
  const { rows: emailRows } = await query<{ id: string; ghl_contact_id: string | null; email: string }>(
    `SELECT id, ghl_contact_id, email, created_at FROM contacts
      WHERE email IS NOT NULL AND deleted_at IS NULL
      ORDER BY created_at ASC`
  )
  if (emailRows.length > 0) {
    const byEmail = new Map<string, typeof emailRows>()
    for (const p of emailRows) {
      if (!p.email) continue
      const key = p.email.toLowerCase()
      const arr = byEmail.get(key) || []
      arr.push(p)
      byEmail.set(key, arr)
    }
    const emailDupeIds: string[] = []
    for (const [, rowsForEmail] of byEmail) {
      if (rowsForEmail.length <= 1) continue
      const withGhl = rowsForEmail.filter((r) => r.ghl_contact_id)
      const keep = withGhl.length > 0 ? withGhl[0] : rowsForEmail[0]
      rowsForEmail.filter((r) => r.id !== keep.id).forEach((r) => emailDupeIds.push(r.id))
    }
    if (emailDupeIds.length > 0) {
      await query(`UPDATE contacts SET deleted_at = NOW() WHERE id = ANY($1::uuid[])`, [emailDupeIds])
    }
  }

  // ── Step 3: Sync contacts from GHL ───────────────────────────
  const { contacts, complete } = await ghl.getAllContacts()
  let created = 0
  let updated = 0
  let restored = 0
  let failed = 0
  const syncedContactIds: string[] = []

  // This sync operates on ONE location's CRM. New contacts belong to that
  // location, and archiving is scoped to it (so e.g. KC's sync never touches
  // Evidence's contacts).
  const { getActiveClinicId } = await import('@/lib/clinics/context')
  const activeClinicId = await getActiveClinicId()
  const targetClinicId = activeClinicId
    ?? (await query<{ id: string }>(`SELECT id FROM clinics WHERE is_primary LIMIT 1`)).rows[0]?.id
    ?? null

  for (const contact of contacts as Record<string, unknown>[]) {
    const contactId = contact.id as string
    if (!contactId) continue
    syncedContactIds.push(contactId)

    // One failing contact must not abort the whole sync (older code aborted the
    // entire loop on the first upsert error, silently dropping everyone after).
    try {
      const email = (contact.email as string | undefined)?.toLowerCase() || null
      const phone = (contact.phone as string | undefined)?.replace(/\D/g, '') || null
      const tags = Array.isArray(contact.tags) ? (contact.tags as string[]) : []

      let existingId: string | null = null
      let wasArchived = false
      // Match by ghl_contact_id INCLUDING archived rows so a contact that
      // reappears in GHL is restored rather than duplicated.
      const { rows: byGhl } = await query<{ id: string; deleted_at: string | null }>(
        `SELECT id, deleted_at FROM contacts WHERE ghl_contact_id = $1
          ORDER BY (deleted_at IS NULL) DESC LIMIT 1`,
        [contactId]
      )
      if (byGhl[0]) { existingId = byGhl[0].id; wasArchived = byGhl[0].deleted_at != null }

      if (!existingId && email) {
        const { rows } = await query<{ id: string }>(
          `SELECT id FROM contacts WHERE email = $1 AND deleted_at IS NULL LIMIT 1`,
          [email]
        )
        existingId = rows[0]?.id ?? null
      }
      if (!existingId && phone) {
        const { rows } = await query<{ id: string }>(
          `SELECT id FROM contacts WHERE primary_phone = $1 AND deleted_at IS NULL LIMIT 1`,
          [phone]
        )
        existingId = rows[0]?.id ?? null
      }

      const firstName = (contact.firstName as string) || ''
      const lastName = (contact.lastName as string) || ''
      const emailVal = (contact.email as string) || null
      const phoneVal = (contact.phone as string) || null

      if (existingId) {
        // Restore (clear deleted_at) if it had been archived.
        await query(
          `UPDATE contacts
              SET first_name = $1, last_name = $2, email = $3, primary_phone = $4,
                  ghl_contact_id = $5, status = 'Active', tags = $6,
                  deleted_at = NULL, updated_at = NOW()
            WHERE id = $7`,
          [firstName, lastName, emailVal, phoneVal, contactId, tags, existingId]
        )
        if (wasArchived) restored++
        else updated++
      } else {
        await query(
          `INSERT INTO contacts
             (first_name, last_name, email, primary_phone, ghl_contact_id, clinic_id, status, tags, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, 'Active', $7, NOW(), NOW())`,
          [firstName, lastName, emailVal, phoneVal, contactId, targetClinicId, tags]
        )
        created++
      }
    } catch (e) {
      failed++
      console.warn('[syncGhlContacts] contact upsert failed:', contactId, (e as Error).message)
    }
  }

  // ── Step 4: Archive contacts removed from GHL ────────────────
  // Keep the record (archived, hidden from the contacts screen) so the screen
  // mirrors GHL. ONLY runs on a verified-complete fetch so a partial/failed
  // pull can never mass-archive live contacts. Critically, each candidate is
  // VERIFIED against GHL (GET /contacts/:id) before archiving — a contact merely
  // missing from this run's pagination (a real GHL quirk) is kept, not archived.
  // This stops the "contact keeps disappearing then reappearing on sync" flip-flop.
  let archived = 0
  if (complete && syncedContactIds.length > 0) {
    // Scope archiving to THIS location's contacts so one CRM's sync can never
    // archive another location's records.
    const { rows: candidates } = await query<{ id: string; ghl_contact_id: string }>(
      `SELECT id, ghl_contact_id FROM contacts
        WHERE deleted_at IS NULL
          AND ghl_contact_id IS NOT NULL
          AND clinic_id IS NOT DISTINCT FROM $2
          AND NOT (ghl_contact_id = ANY($1::text[]))`,
      [syncedContactIds, targetClinicId]
    )
    // If an implausible number of contacts look "removed", the pull was almost
    // certainly incomplete despite the flag — skip archiving entirely.
    const cap = Math.max(50, Math.ceil(syncedContactIds.length * 0.25))
    if (candidates.length <= cap) {
      for (const c of candidates) {
        let goneFromCrm = false
        try {
          await ghl.getContact(c.ghl_contact_id) // exists in GHL → keep (pagination missed it)
        } catch (e) {
          if ((e as { status?: number }).status === 404) goneFromCrm = true
        }
        if (goneFromCrm) {
          await query(
            `UPDATE contacts SET deleted_at = NOW(), status = 'Archived', updated_at = NOW() WHERE id = $1`,
            [c.id]
          )
          archived++
        }
      }
    } else {
      console.warn(`[syncGhlContacts] skipped archiving — ${candidates.length} candidates exceeds cap ${cap} (likely partial pull)`)
    }
  }

  await query(
    `INSERT INTO ghl_sync_log (sync_date, records_synced, status) VALUES (NOW(), $1, $2)`,
    [contacts.length, complete ? 'success' : 'partial']
  ).catch(() => {})

  return { created, updated, restored, archived, failed, total: contacts.length, complete }
}
