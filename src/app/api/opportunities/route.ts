import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth/middleware'
import { getGHLClient } from '@/lib/ghl/getClient'

export const runtime = 'nodejs'

const PAGE_LIMIT = 100
const MAX_PAGES = 5 // safety cap: 500 opportunities per board load

function isCrmNotConnected(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : ''
  return /not connected|credentials incomplete/i.test(msg)
}

export async function GET(request: NextRequest) {
  try {
    const auth = requireAuth(request)
    if (auth instanceof NextResponse) return auth

    const { searchParams } = new URL(request.url)
    const requestedPipelineId = searchParams.get('pipelineId')?.trim() || undefined

    let ghl
    try {
      ghl = await getGHLClient()
    } catch (err: unknown) {
      if (isCrmNotConnected(err)) {
        return NextResponse.json(
          { error: (err as Error).message, code: 'CRM_NOT_CONNECTED' },
          { status: 400 }
        )
      }
      throw err
    }

    const pipelines = await ghl.getPipelines()

    if (!pipelines.length) {
      return NextResponse.json({ pipelines: [], opportunities: [], pipelineId: null })
    }

    // Use the requested pipeline when it exists, otherwise fall back to the first.
    const active =
      (requestedPipelineId && pipelines.find((p) => p.id === requestedPipelineId)) ||
      pipelines[0]
    const pipelineId = active.id as string

    // The CRM search endpoint is paginated — walk pages until a short page.
    const opportunities: Record<string, unknown>[] = []
    for (let page = 1; page <= MAX_PAGES; page++) {
      const { opportunities: batch } = await ghl.searchOpportunities({
        pipeline_id: pipelineId,
        limit: PAGE_LIMIT,
        page,
      })
      opportunities.push(...batch)
      if (batch.length < PAGE_LIMIT) break
    }

    return NextResponse.json({ pipelines, opportunities, pipelineId })
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to load opportunities'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = requireAuth(request)
    if (auth instanceof NextResponse) return auth

    const body = await request.json()
    const { name, pipelineId, pipelineStageId, monetaryValue, contactId, status } = body || {}

    if (!name || typeof name !== 'string' || !name.trim()) {
      return NextResponse.json({ error: 'Opportunity name is required' }, { status: 400 })
    }
    if (!pipelineId || !pipelineStageId) {
      return NextResponse.json(
        { error: 'A pipeline and pipeline stage are required' },
        { status: 400 }
      )
    }

    // The CRM requires every opportunity to be attached to a contact.
    if (!contactId || typeof contactId !== 'string') {
      return NextResponse.json(
        { error: 'A contact is required — pick a CRM-linked contact' },
        { status: 400 }
      )
    }

    let ghl
    try {
      ghl = await getGHLClient()
    } catch (err: unknown) {
      if (isCrmNotConnected(err)) {
        return NextResponse.json(
          { error: (err as Error).message, code: 'CRM_NOT_CONNECTED' },
          { status: 400 }
        )
      }
      throw err
    }

    const value = Number(monetaryValue)
    const opportunity = await ghl.createOpportunity({
      pipelineId,
      pipelineStageId,
      name: name.trim(),
      status: status || 'open',
      ...(Number.isFinite(value) && value > 0 ? { monetaryValue: value } : {}),
      ...(contactId ? { contactId } : {}),
    })

    return NextResponse.json({ opportunity })
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to create opportunity'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
