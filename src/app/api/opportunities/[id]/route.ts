import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth/middleware'
import { getGHLClient } from '@/lib/ghl/getClient'

export const runtime = 'nodejs'

function isCrmNotConnected(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : ''
  return /not connected|credentials incomplete/i.test(msg)
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const auth = requireAuth(request)
    if (auth instanceof NextResponse) return auth

    const body = await request.json()
    const { pipelineStageId, status, name, monetaryValue, pipelineId } = body || {}

    const hasStageOrStatus = pipelineStageId !== undefined || status !== undefined
    const hasFieldUpdates = name !== undefined || monetaryValue !== undefined

    if (!hasStageOrStatus && !hasFieldUpdates) {
      return NextResponse.json({ error: 'No updatable fields provided' }, { status: 400 })
    }

    if (status !== undefined && !['open', 'won', 'lost', 'abandoned'].includes(status)) {
      return NextResponse.json({ error: 'Invalid status' }, { status: 400 })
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

    let opportunity: unknown = null

    // Stage moves go through the general update endpoint — the /status
    // endpoint rejects pipeline/stage fields and only accepts { status }.
    if (pipelineStageId !== undefined) {
      opportunity = await ghl.updateOpportunity(id, {
        ...(pipelineId !== undefined ? { pipelineId } : {}),
        pipelineStageId,
      })
    }
    if (status !== undefined) {
      opportunity = await ghl.updateOpportunityStatus(id, status)
    }

    // Name / value edits go through the general update endpoint.
    if (hasFieldUpdates) {
      const updates: Record<string, unknown> = {}
      if (name !== undefined) {
        if (typeof name !== 'string' || !name.trim()) {
          return NextResponse.json({ error: 'Opportunity name cannot be empty' }, { status: 400 })
        }
        updates.name = name.trim()
      }
      if (monetaryValue !== undefined) {
        const value = Number(monetaryValue)
        if (!Number.isFinite(value) || value < 0) {
          return NextResponse.json({ error: 'Invalid monetary value' }, { status: 400 })
        }
        updates.monetaryValue = value
      }
      opportunity = await ghl.updateOpportunity(id, updates)
    }

    return NextResponse.json({ success: true, opportunity })
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to update opportunity'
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

    await ghl.deleteOpportunity(id)
    return NextResponse.json({ success: true })
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to delete opportunity'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
