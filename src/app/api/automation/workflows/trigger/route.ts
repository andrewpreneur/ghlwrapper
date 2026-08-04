import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth/middleware'
import { getGHLClient } from '@/lib/ghl/getClient'

export const runtime = 'nodejs'

// POST /api/automation/workflows/trigger
// Body: { workflowId, ghlContactId, action: 'add' | 'remove' }
// Enrolls (or removes) a CRM contact in a workflow.
export async function POST(request: NextRequest) {
  const auth = requireAuth(request)
  if (auth instanceof NextResponse) return auth

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  const workflowId = typeof body.workflowId === 'string' ? body.workflowId.trim() : ''
  const ghlContactId = typeof body.ghlContactId === 'string' ? body.ghlContactId.trim() : ''
  const action = body.action

  if (!workflowId) {
    return NextResponse.json({ error: 'workflowId is required' }, { status: 400 })
  }
  if (!ghlContactId) {
    return NextResponse.json({ error: 'ghlContactId is required' }, { status: 400 })
  }
  if (action !== 'add' && action !== 'remove') {
    return NextResponse.json({ error: "action must be 'add' or 'remove'" }, { status: 400 })
  }

  try {
    const ghl = await getGHLClient()
    const result = action === 'add'
      ? await ghl.addContactToWorkflow(ghlContactId, workflowId)
      : await ghl.removeContactFromWorkflow(ghlContactId, workflowId)
    return NextResponse.json({ ok: true, action, result })
  } catch (e: unknown) {
    const message = (e as Error)?.message || 'Workflow update failed'
    const notConnected = /not connected|credentials incomplete/i.test(message)
    if (notConnected) {
      return NextResponse.json({ error: message, notConnected: true }, { status: 400 })
    }
    const status = (e as { status?: number })?.status
    console.error('[automation/workflows/trigger] failed:', status ?? '-', message, (e as { data?: unknown })?.data)
    // Surface the CRM's real message so the UI can show why (e.g. contact already in workflow).
    return NextResponse.json({ error: message }, { status: status && status >= 400 && status < 500 ? status : 500 })
  }
}
