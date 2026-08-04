import { createMcpHandler } from 'mcp-handler'
import { z } from 'zod'
import { query } from '@/lib/db/pool'
import { processDueRuns } from '@/lib/flows/engine'
import { validateSteps } from '@/lib/flows/validate'
import { ACTION_META } from '@/lib/flows/types'
import { getGHLClient } from '@/lib/ghl/getClient'

// ============================================================
// Simply SaaS MCP server — lets external agents build and run Flows and read
// core CRM data. Auth: Authorization: Bearer <MCP_SECRET> (see README).
// Endpoint: /api/mcp/mcp (streamable HTTP).
// ============================================================

export const runtime = 'nodejs'
export const maxDuration = 60

const json = (v: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(v, null, 2) }] })
const fail = (message: string) => ({ content: [{ type: 'text' as const, text: JSON.stringify({ error: message }) }], isError: true })

// MCP calls have no user session — resolve the location explicitly (by name
// or id) or fall back to the primary location.
async function resolveClinicId(location?: string): Promise<string | null> {
  if (location) {
    const { rows } = await query<{ id: string }>(
      `SELECT id FROM clinics WHERE id::text = $1 OR LOWER(name) = LOWER($1) LIMIT 1`, [location]
    )
    if (!rows[0]) throw new Error(`No location matching "${location}"`)
    return rows[0].id
  }
  const { rows } = await query<{ id: string }>(`SELECT id FROM clinics WHERE is_primary LIMIT 1`)
  return rows[0]?.id ?? null
}

const locationParam = z.string().optional().describe('Location name or id; defaults to the primary location')

const handler = createMcpHandler(
  (server) => {
    server.registerTool(
      'describe_flow_schema',
      { description: 'The flow definition format: every available action type with its config fields, logic steps (wait, condition), personalization tokens, and a complete example. Read this before creating or updating a flow.', inputSchema: z.object({}) },
      async () => json({
        definition_format: {
          trigger: 'manual',
          steps: 'FlowStep[] — executed top to bottom',
          FlowStep: {
            id: 'string — any unique id (uuid recommended)',
            type: 'one of the action types below',
            config: 'object — fields per action type',
            then: 'FlowStep[] — only for type "condition": steps when the condition is TRUE',
            else: 'FlowStep[] — only for type "condition": steps when FALSE',
          },
        },
        actions: ACTION_META.map((a) => ({ type: a.type, label: a.label, desc: a.desc, config_fields: a.fields.map((f) => f.key) })),
        config_notes: {
          wait: '{ amount: number, unit: "minutes"|"hours"|"days" } — parks the run durably',
          condition: '{ check: "has_tag"|"no_tag"|"has_email"|"has_phone"|"field_equals"|"field_contains", tag?, field?, value? }',
          enroll_crm_workflow: '{ workflowIds: string[] } — ids from list_crm_workflows',
          create_opportunity: '{ name, pipelineId, pipelineStageId, monetaryValue? } — ids from list_pipelines',
          send_sms: '{ message } — contact needs a phone; send_email: { subject, message } — needs an email',
        },
        personalization_tokens: ['{{first_name}}', '{{last_name}}', '{{full_name}}', '{{email}}', '{{phone}}', '{{address}}', '{{city}}', '{{state}}', '{{zip}}'],
        example: {
          trigger: 'manual',
          steps: [
            { id: 's1', type: 'send_sms', config: { message: 'Hey {{first_name}}, welcome!' } },
            { id: 's2', type: 'wait', config: { amount: 1, unit: 'days' } },
            { id: 's3', type: 'condition', config: { check: 'has_tag', tag: 'vip' },
              then: [{ id: 's4', type: 'add_tag', config: { tags: 'vip-welcomed' } }],
              else: [{ id: 's5', type: 'create_task', config: { title: 'Follow up with {{first_name}}', dueInDays: 3 } }] },
          ],
        },
      })
    )

    server.registerTool(
      'list_flows',
      { description: 'List automation flows for a location (id, name, status, run counts).', inputSchema: z.object({ location: locationParam }) },
      async ({ location }) => {
        try {
          const cid = await resolveClinicId(location)
          const { rows } = await query(
            `SELECT f.id, f.name, f.status, f.updated_at,
                    (SELECT COUNT(*)::int FROM flow_runs r WHERE r.flow_id = f.id) AS total_runs,
                    (SELECT COUNT(*)::int FROM flow_runs r WHERE r.flow_id = f.id AND r.status = 'running') AS active_runs
               FROM flows f WHERE f.clinic_id IS NOT DISTINCT FROM $1 ORDER BY f.updated_at DESC`, [cid]
          )
          return json({ flows: rows })
        } catch (e) { return fail((e as Error).message) }
      }
    )

    server.registerTool(
      'get_flow',
      { description: 'Get a flow including its full definition.', inputSchema: z.object({ flowId: z.string().describe('Flow id from list_flows') }) },
      async ({ flowId }) => {
        const { rows } = await query(`SELECT id, name, status, definition, created_at, updated_at FROM flows WHERE id = $1`, [flowId])
        return rows[0] ? json({ flow: rows[0] }) : fail('Flow not found')
      }
    )

    server.registerTool(
      'create_flow',
      { description: 'Create a flow. Definition optional — call describe_flow_schema first for the format. New flows start as drafts.', inputSchema: z.object({
        name: z.string().min(1).describe('Flow name'),
        definition: z.object({ trigger: z.literal('manual').optional(), steps: z.array(z.record(z.string(), z.unknown())) }).optional()
          .describe('Flow definition; see describe_flow_schema'),
        location: locationParam,
      }) },
      async ({ name, definition, location }) => {
        try {
          const cid = await resolveClinicId(location)
          if (definition) {
            const err = validateSteps(definition.steps)
            if (err) return fail(`Invalid definition: ${err}`)
          }
          const def = definition ? { trigger: 'manual', steps: definition.steps } : { trigger: 'manual', steps: [] }
          const { rows } = await query(
            `INSERT INTO flows (clinic_id, name, definition) VALUES ($1, $2, $3::jsonb) RETURNING id, name, status`,
            [cid, name.trim(), JSON.stringify(def)]
          )
          return json({ flow: rows[0], hint: 'Flow is a draft. Use update_flow to set status "active", and run_flow to start it for contacts.' })
        } catch (e) { return fail((e as Error).message) }
      }
    )

    server.registerTool(
      'update_flow',
      { description: 'Update a flow: rename, replace its definition, or set status (draft/active).', inputSchema: z.object({
        flowId: z.string(),
        name: z.string().min(1).optional(),
        status: z.enum(['draft', 'active']).optional(),
        definition: z.object({ trigger: z.literal('manual').optional(), steps: z.array(z.record(z.string(), z.unknown())) }).optional(),
      }) },
      async ({ flowId, name, status, definition }) => {
        try {
          const sets: string[] = []
          const vals: unknown[] = []
          let i = 1
          if (name) { sets.push(`name = $${i++}`); vals.push(name.trim()) }
          if (status) { sets.push(`status = $${i++}`); vals.push(status) }
          if (definition) {
            const err = validateSteps(definition.steps)
            if (err) return fail(`Invalid definition: ${err}`)
            sets.push(`definition = $${i++}::jsonb`)
            vals.push(JSON.stringify({ trigger: 'manual', steps: definition.steps }))
          }
          if (!sets.length) return fail('Nothing to update')
          sets.push('updated_at = NOW()')
          vals.push(flowId)
          const { rows } = await query(`UPDATE flows SET ${sets.join(', ')} WHERE id = $${i} RETURNING id, name, status`, vals)
          return rows[0] ? json({ flow: rows[0] }) : fail('Flow not found')
        } catch (e) { return fail((e as Error).message) }
      }
    )

    server.registerTool(
      'run_flow',
      { description: 'Start a flow for contacts (manual trigger). Identify contacts by email or by contact id from search_contacts. Contacts already mid-run are skipped.', inputSchema: z.object({
        flowId: z.string(),
        contacts: z.array(z.string()).min(1).max(100).describe('Contact emails and/or contact ids'),
      }) },
      async ({ flowId, contacts }) => {
        try {
          const { rows: flowRows } = await query<{ id: string; clinic_id: string | null; definition: { steps: unknown[] } }>(
            `SELECT id, clinic_id, definition FROM flows WHERE id = $1`, [flowId]
          )
          const flow = flowRows[0]
          if (!flow) return fail('Flow not found')
          if (!flow.definition?.steps?.length) return fail('Flow has no steps')
          const { rows: found } = await query<{ id: string }>(
            `SELECT id FROM contacts
              WHERE (id::text = ANY($1) OR LOWER(email) = ANY($2))
                AND deleted_at IS NULL AND ghl_contact_id IS NOT NULL`,
            [contacts, contacts.map((c) => c.toLowerCase())]
          )
          if (!found.length) return fail('No CRM-linked contacts matched')
          const { rows: created } = await query(
            `INSERT INTO flow_runs (flow_id, clinic_id, contact_id)
             SELECT $1, $2, c.id FROM unnest($3::uuid[]) AS c(id)
              WHERE NOT EXISTS (SELECT 1 FROM flow_runs r WHERE r.flow_id = $1 AND r.contact_id = c.id AND r.status = 'running')
             RETURNING id`,
            [flowId, flow.clinic_id, found.map((c) => c.id)]
          )
          const processed = await processDueRuns(Math.min(created.length, 25))
          return json({ started: created.length, matched_contacts: found.length, processed_immediately: processed })
        } catch (e) { return fail((e as Error).message) }
      }
    )

    server.registerTool(
      'get_flow_runs',
      { description: 'Recent runs of a flow with per-step logs (status, errors, timing).', inputSchema: z.object({ flowId: z.string() }) },
      async ({ flowId }) => {
        const { rows: runs } = await query(
          `SELECT r.id, r.status, r.error, r.started_at, r.finished_at, r.next_run_at, c.first_name, c.last_name, c.email
             FROM flow_runs r LEFT JOIN contacts c ON c.id = r.contact_id
            WHERE r.flow_id = $1 ORDER BY r.started_at DESC LIMIT 25`, [flowId]
        )
        const ids = runs.map((r: { id: string }) => r.id)
        const { rows: logs } = ids.length
          ? await query(`SELECT run_id, action, status, detail, created_at FROM flow_run_logs WHERE run_id = ANY($1::uuid[]) ORDER BY created_at`, [ids])
          : { rows: [] }
        return json({ runs, logs })
      }
    )

    server.registerTool(
      'search_contacts',
      { description: 'Search contacts by name, email, or phone. Returns local contact ids usable with run_flow.', inputSchema: z.object({ search: z.string().min(1), location: locationParam, limit: z.number().int().min(1).max(50).optional() }) },
      async ({ search, location, limit }) => {
        try {
          const cid = await resolveClinicId(location)
          const { rows } = await query(
            `SELECT id, first_name, last_name, email, primary_phone, tags,
                    (ghl_contact_id IS NOT NULL) AS crm_linked
               FROM contacts
              WHERE deleted_at IS NULL AND clinic_id IS NOT DISTINCT FROM $1
                AND (first_name ILIKE $2 OR last_name ILIKE $2 OR email ILIKE $2 OR primary_phone ILIKE $2)
              ORDER BY last_name, first_name LIMIT $3`,
            [cid, `%${search}%`, limit ?? 20]
          )
          return json({ contacts: rows })
        } catch (e) { return fail((e as Error).message) }
      }
    )

    server.registerTool(
      'list_pipelines',
      { description: 'Live CRM pipelines with their stages (ids needed for create_opportunity steps).', inputSchema: z.object({ location: locationParam }) },
      async ({ location }) => {
        try {
          const cid = await resolveClinicId(location)
          const ghl = await getGHLClient(cid || undefined)
          const pipelines = await ghl.getPipelines()
          return json({
            pipelines: (pipelines as Array<{ id: string; name: string; stages?: Array<{ id: string; name: string }> }>).map((p) => ({
              id: p.id, name: p.name, stages: (p.stages || []).map((s) => ({ id: s.id, name: s.name })),
            })),
          })
        } catch (e) { return fail((e as Error).message) }
      }
    )

    server.registerTool(
      'list_crm_workflows',
      { description: 'Live CRM-side workflows (ids needed for enroll_crm_workflow steps).', inputSchema: z.object({ location: locationParam }) },
      async ({ location }) => {
        try {
          const cid = await resolveClinicId(location)
          const ghl = await getGHLClient(cid || undefined)
          const workflows = await ghl.getWorkflows()
          return json({ workflows: (workflows as Array<{ id: string; name: string; status: string }>).map((w) => ({ id: w.id, name: w.name, status: w.status })) })
        } catch (e) { return fail((e as Error).message) }
      }
    )
  },
  {
    serverInfo: { name: 'simply-saas', version: '1.0.0' },
    verboseLogs: false,
  }
)

// Bearer-token gate: every MCP request must present the MCP_SECRET.
function authorized(request: Request): boolean {
  const secret = process.env.MCP_SECRET
  if (!secret) return false
  const header = request.headers.get('authorization') || ''
  return header === `Bearer ${secret}`
}

const guarded = (request: Request) => {
  if (!authorized(request)) {
    return new Response(JSON.stringify({ error: process.env.MCP_SECRET ? 'Unauthorized' : 'MCP disabled — set MCP_SECRET to enable' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    })
  }
  return handler(request)
}

export { guarded as GET, guarded as POST, guarded as DELETE }
