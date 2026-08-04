import 'server-only'
import { query, getClient } from '@/lib/db/pool'
import { getGHLClient } from '@/lib/ghl/getClient'
import type { GHLClient } from '@/lib/ghl/client'
import type { FlowDefinition, FlowPath, FlowStep, WaitUnit } from './types'

// ============================================================
// Flow execution engine. Runs are DB-backed and resumable: the `pointer`
// column stores a path into the definition tree, and `next_run_at` makes
// waits durable — a run parks itself and the ticker wakes it later.
// ============================================================

interface RunRow {
  id: string
  flow_id: string
  clinic_id: string | null
  contact_id: string
  status: string
  pointer: FlowPath
  next_run_at: string
}

interface ContactRow {
  id: string
  first_name: string | null
  last_name: string | null
  email: string | null
  primary_phone: string | null
  ghl_contact_id: string | null
  tags: string[] | null
  address_street: string | null
  address_city: string | null
  address_state: string | null
  address_zip: string | null
  status: string | null
}

const MAX_STEPS_PER_TICK = 50
const UNIT_MS: Record<WaitUnit, number> = { minutes: 60_000, hours: 3_600_000, days: 86_400_000 }

// ── Path navigation ──────────────────────────────────────────

export function getStepAt(steps: FlowStep[], path: FlowPath): FlowStep | null {
  let arr = steps
  for (let i = 0; i < path.length; i++) {
    const seg = path[i]
    if (typeof seg === 'number') {
      const step = arr[seg]
      if (!step) return null
      if (i === path.length - 1) return step
      const branch = path[i + 1]
      if (branch !== 'then' && branch !== 'else') return null
      arr = step[branch] || []
      i++ // consume the branch segment; next iteration reads the index
    } else {
      return null
    }
  }
  return null
}

function stepExistsAt(steps: FlowStep[], path: FlowPath): boolean {
  return getStepAt(steps, path) !== null
}

/** The path of the step that follows `path` (popping out of finished branches). Null = flow done. */
export function nextPath(steps: FlowStep[], path: FlowPath): FlowPath | null {
  const p: FlowPath = [...path]
  p[p.length - 1] = (p[p.length - 1] as number) + 1
  for (;;) {
    if (stepExistsAt(steps, p)) return p
    if (p.length <= 1) return null
    p.pop()          // branch index
    p.pop()          // 'then' | 'else'
    p[p.length - 1] = (p[p.length - 1] as number) + 1
  }
}

// ── Personalization ──────────────────────────────────────────

function personalize(template: string, contact: ContactRow): string {
  const first = (contact.first_name || '').trim()
  const last = (contact.last_name || '').trim()
  const address = [contact.address_street, contact.address_city, contact.address_state, contact.address_zip]
    .map((v) => (v || '').trim()).filter(Boolean).join(', ')
  const map: Record<string, string> = {
    first_name: first || 'there',
    last_name: last,
    full_name: [first, last].filter(Boolean).join(' ') || 'there',
    email: contact.email || '',
    phone: contact.primary_phone || '',
    address,
    city: contact.address_city || '',
    state: contact.address_state || '',
    zip: contact.address_zip || '',
  }
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (m, key: string) => (key.toLowerCase() in map ? map[key.toLowerCase()] : m))
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br/>')

// ── Actions ──────────────────────────────────────────────────

async function runAction(step: FlowStep, contact: ContactRow, ghl: GHLClient): Promise<string> {
  const cfg = step.config || {}
  const gid = contact.ghl_contact_id
  if (!gid) throw new Error('Contact is not linked to the CRM')
  const msg = typeof cfg.message === 'string' ? personalize(cfg.message, contact) : ''

  switch (step.type) {
    case 'send_sms': {
      if (!msg.trim()) throw new Error('SMS message is empty')
      await ghl.sendMessage({ type: 'SMS', contactId: gid, message: msg })
      return 'SMS sent'
    }
    case 'send_email': {
      if (!msg.trim()) throw new Error('Email message is empty')
      const subject = personalize(String(cfg.subject || 'Message from us'), contact)
      await ghl.sendMessage({ type: 'Email', contactId: gid, message: msg, subject, html: escapeHtml(msg) })
      return 'Email sent'
    }
    case 'send_instagram': {
      if (!msg.trim()) throw new Error('Message is empty')
      await ghl.sendMessage({ type: 'IG', contactId: gid, message: msg })
      return 'Instagram DM sent'
    }
    case 'send_facebook': {
      if (!msg.trim()) throw new Error('Message is empty')
      await ghl.sendMessage({ type: 'FB', contactId: gid, message: msg })
      return 'Facebook message sent'
    }
    case 'send_whatsapp': {
      if (!msg.trim()) throw new Error('Message is empty')
      await ghl.sendMessage({ type: 'WhatsApp', contactId: gid, message: msg })
      return 'WhatsApp message sent'
    }
    case 'add_tag': {
      const tags = parseTags(cfg.tags)
      if (!tags.length) throw new Error('No tags configured')
      await ghl.addContactTags(gid, tags)
      return `Added tags: ${tags.join(', ')}`
    }
    case 'remove_tag': {
      const tags = parseTags(cfg.tags)
      if (!tags.length) throw new Error('No tags configured')
      await ghl.removeContactTags(gid, tags)
      return `Removed tags: ${tags.join(', ')}`
    }
    case 'add_note': {
      const body = personalize(String(cfg.body || ''), contact)
      if (!body.trim()) throw new Error('Note is empty')
      await ghl.createContactNote(gid, body)
      return 'Note added'
    }
    case 'create_task': {
      const title = personalize(String(cfg.title || ''), contact)
      if (!title.trim()) throw new Error('Task title is empty')
      const dueDays = Number(cfg.dueInDays ?? 3) || 3
      await ghl.createContactTask(gid, {
        title,
        body: personalize(String(cfg.body || ''), contact) || undefined,
        dueDate: new Date(Date.now() + dueDays * 86_400_000).toISOString(),
      })
      return `Task created (due in ${dueDays}d)`
    }
    case 'create_opportunity': {
      const name = personalize(String(cfg.name || ''), contact)
      if (!name.trim()) throw new Error('Opportunity name is empty')
      if (!cfg.pipelineId || !cfg.pipelineStageId) throw new Error('Pick a pipeline and stage')
      await ghl.createOpportunity({
        name,
        pipelineId: cfg.pipelineId,
        pipelineStageId: cfg.pipelineStageId,
        monetaryValue: Number(cfg.monetaryValue) || 0,
        contactId: gid,
        status: 'open',
      })
      return 'Opportunity created'
    }
    case 'enroll_crm_workflow': {
      // workflowIds (multi) with workflowId kept for older definitions.
      const ids = (Array.isArray(cfg.workflowIds) ? cfg.workflowIds : [cfg.workflowId])
        .map((v) => String(v || '').trim()).filter(Boolean)
      if (!ids.length) throw new Error('Pick at least one CRM workflow')
      for (const wid of ids) await ghl.addContactToWorkflow(gid, wid)
      return `Enrolled in ${ids.length} CRM workflow${ids.length === 1 ? '' : 's'}`
    }
    default:
      throw new Error(`Unknown action: ${step.type}`)
  }
}

function parseTags(v: unknown): string[] {
  if (Array.isArray(v)) return v.map(String).map((s) => s.trim()).filter(Boolean)
  return String(v || '').split(',').map((s) => s.trim()).filter(Boolean)
}

function evalCondition(step: FlowStep, contact: ContactRow): boolean {
  const check = String(step.config?.check || 'has_email')
  const tag = String(step.config?.tag || '').trim().toLowerCase()
  const tags = (contact.tags || []).map((t) => String(t).toLowerCase())
  const field = String(step.config?.field || '')
  const value = String(step.config?.value || '').trim().toLowerCase()
  const fieldValue = String((contact as unknown as Record<string, unknown>)[field] ?? '').trim().toLowerCase()
  switch (check) {
    case 'has_tag': return !!tag && tags.includes(tag)
    case 'no_tag': return !tag || !tags.includes(tag)
    case 'has_email': return !!contact.email?.trim()
    case 'has_phone': return !!contact.primary_phone?.trim()
    case 'field_equals': return !!field && fieldValue === value
    case 'field_contains': return !!field && !!value && fieldValue.includes(value)
    default: return false
  }
}

// ── Run execution ────────────────────────────────────────────

async function log(runId: string, stepId: string | null, action: string, status: string, detail: string) {
  await query(
    `INSERT INTO flow_run_logs (run_id, step_id, action, status, detail) VALUES ($1,$2,$3,$4,$5)`,
    [runId, stepId, action, status, detail.slice(0, 500)]
  ).catch(() => {})
}

async function finishRun(runId: string, status: 'completed' | 'failed', error?: string) {
  await query(
    `UPDATE flow_runs SET status = $2, error = $3, finished_at = NOW() WHERE id = $1`,
    [runId, status, error || null]
  )
}

/** Execute one run until it completes, fails, or parks on a wait. */
export async function executeRun(run: RunRow): Promise<void> {
  const { rows: flowRows } = await query<{ definition: FlowDefinition; status: string }>(
    `SELECT definition, status FROM flows WHERE id = $1`, [run.flow_id]
  )
  const flow = flowRows[0]
  if (!flow) { await finishRun(run.id, 'failed', 'Flow no longer exists'); return }

  const { rows: contactRows } = await query<ContactRow>(
    `SELECT id, first_name, last_name, email, primary_phone, ghl_contact_id, tags,
            address_street, address_city, address_state, address_zip, status
       FROM contacts WHERE id = $1 LIMIT 1`, [run.contact_id]
  )
  const contact = contactRows[0]
  if (!contact) { await finishRun(run.id, 'failed', 'Contact no longer exists'); return }

  let ghl: GHLClient
  try {
    ghl = await getGHLClient(run.clinic_id || undefined)
  } catch (e) {
    await finishRun(run.id, 'failed', `CRM not connected: ${(e as Error).message}`)
    return
  }

  const steps = flow.definition?.steps || []
  let pointer: FlowPath = Array.isArray(run.pointer) && run.pointer.length ? run.pointer : [0]

  for (let i = 0; i < MAX_STEPS_PER_TICK; i++) {
    const step = getStepAt(steps, pointer)
    if (!step) { await finishRun(run.id, 'completed'); return }

    if (step.type === 'wait') {
      const amount = Math.max(0, Number(step.config?.amount ?? 0))
      const unit = (step.config?.unit as WaitUnit) || 'minutes'
      const ms = amount * (UNIT_MS[unit] || UNIT_MS.minutes)
      const after = nextPath(steps, pointer)
      await log(run.id, step.id, 'wait', 'ok', `Waiting ${amount} ${unit}`)
      if (!after) { await finishRun(run.id, 'completed'); return }
      await query(
        `UPDATE flow_runs SET pointer = $2::jsonb, next_run_at = NOW() + ($3 || ' milliseconds')::interval WHERE id = $1`,
        [run.id, JSON.stringify(after), String(Math.round(ms))]
      )
      return
    }

    if (step.type === 'condition') {
      const yes = evalCondition(step, contact)
      const branch = yes ? 'then' : 'else'
      const branchSteps = step[branch] || []
      await log(run.id, step.id, 'condition', 'ok', `${String(step.config?.check)} → ${yes ? 'Yes' : 'No'}`)
      pointer = branchSteps.length
        ? [...pointer, branch, 0]
        : (nextPath(steps, pointer) ?? [])
      if (!pointer.length) { await finishRun(run.id, 'completed'); return }
      continue
    }

    try {
      const detail = await runAction(step, contact, ghl)
      await log(run.id, step.id, step.type, 'ok', detail)
    } catch (e) {
      const message = (e as Error).message || 'Action failed'
      await log(run.id, step.id, step.type, 'error', message)
      await finishRun(run.id, 'failed', `${step.type}: ${message}`)
      return
    }

    const after = nextPath(steps, pointer)
    if (!after) { await finishRun(run.id, 'completed'); return }
    pointer = after
    await query(`UPDATE flow_runs SET pointer = $2::jsonb WHERE id = $1`, [run.id, JSON.stringify(pointer)])
  }

  // Hit the per-tick step cap — persist progress and let the next tick continue.
  await query(`UPDATE flow_runs SET pointer = $2::jsonb, next_run_at = NOW() WHERE id = $1`, [run.id, JSON.stringify(pointer)])
}

/** Claim and execute due runs. Returns how many were processed. */
export async function processDueRuns(limit = 10): Promise<number> {
  const client = await getClient()
  let due: RunRow[] = []
  try {
    await client.query('BEGIN')
    const { rows } = await client.query(
      `SELECT id, flow_id, clinic_id, contact_id, status, pointer, next_run_at
         FROM flow_runs
        WHERE status = 'running' AND next_run_at <= NOW()
        ORDER BY next_run_at
        LIMIT $1
        FOR UPDATE SKIP LOCKED`,
      [limit]
    )
    due = rows as RunRow[]
    // Push claimed runs slightly into the future so a concurrent tick skips them.
    if (due.length) {
      await client.query(
        `UPDATE flow_runs SET next_run_at = NOW() + INTERVAL '2 minutes' WHERE id = ANY($1::uuid[])`,
        [due.map((r) => r.id)]
      )
    }
    await client.query('COMMIT')
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {})
    throw e
  } finally {
    client.release()
  }

  for (const run of due) {
    try {
      await executeRun(run)
    } catch (e) {
      await finishRun(run.id, 'failed', (e as Error).message || 'Engine error').catch(() => {})
    }
  }
  return due.length
}
