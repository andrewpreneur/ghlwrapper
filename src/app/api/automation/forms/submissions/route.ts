import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth/middleware'
import { getGHLClient } from '@/lib/ghl/getClient'

export const runtime = 'nodejs'

// GET /api/automation/forms/submissions?formId=&page=&limit=&q=
export async function GET(request: NextRequest) {
  const auth = requireAuth(request)
  if (auth instanceof NextResponse) return auth

  try {
    const { searchParams } = new URL(request.url)
    const formId = searchParams.get('formId')?.trim() || undefined
    const q = searchParams.get('q')?.trim() || undefined
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1)
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get('limit') || '20', 10) || 20))

    const ghl = await getGHLClient()
    const { submissions, meta } = await ghl.getFormSubmissions({ formId, page, limit, q })
    return NextResponse.json({ submissions, meta, page, limit })
  } catch (e: unknown) {
    const message = (e as Error)?.message || 'Could not load submissions'
    const notConnected = /not connected|credentials incomplete/i.test(message)
    if (notConnected) {
      return NextResponse.json({ error: message, notConnected: true }, { status: 400 })
    }
    const status = (e as { status?: number })?.status
    console.error('[automation/forms/submissions] failed:', status ?? '-', message)
    return NextResponse.json({ error: message }, { status: status && status >= 400 && status < 500 ? status : 500 })
  }
}
