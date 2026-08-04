import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth/middleware'
import { getGHLClient } from '@/lib/ghl/getClient'

export const runtime = 'nodejs'

const PRODUCT_TYPES = ['DIGITAL', 'PHYSICAL', 'SERVICE'] as const

function crmError(e: unknown): NextResponse {
  const msg = (e as Error)?.message || 'CRM request failed'
  // Not-connected → 400 so the UI can show its "connect your CRM" empty state.
  if (/not connected|credentials incomplete/i.test(msg)) {
    return NextResponse.json({ error: msg, notConnected: true }, { status: 400 })
  }
  const status = (e as { status?: number })?.status
  return NextResponse.json({ error: msg }, { status: status && status >= 400 && status < 500 ? 400 : 502 })
}

// GET /api/products — product catalog from the CRM (?search=&limit=&offset=)
export async function GET(request: NextRequest) {
  const auth = requireAuth(request)
  if (auth instanceof NextResponse) return auth

  const { searchParams } = new URL(request.url)
  const search = searchParams.get('search')?.trim() || undefined
  const limit = Math.min(100, Math.max(1, parseInt(searchParams.get('limit') || '50', 10) || 50))
  const offset = Math.max(0, parseInt(searchParams.get('offset') || '0', 10) || 0)

  try {
    const ghl = await getGHLClient()
    const { products, total } = await ghl.getProducts({ limit, offset, ...(search ? { search } : {}) })
    return NextResponse.json({ products, total, limit, offset })
  } catch (e: unknown) {
    return crmError(e)
  }
}

// POST /api/products — create a product in the CRM
// Body: { name, productType: 'DIGITAL'|'PHYSICAL'|'SERVICE', description? }
export async function POST(request: NextRequest) {
  const auth = requireAuth(request)
  if (auth instanceof NextResponse) return auth

  let body: { name?: string; productType?: string; description?: string }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  const name = body.name?.trim()
  const productType = body.productType?.trim().toUpperCase()
  if (!name) return NextResponse.json({ error: 'Product name is required' }, { status: 400 })
  if (!productType || !PRODUCT_TYPES.includes(productType as (typeof PRODUCT_TYPES)[number])) {
    return NextResponse.json({ error: 'productType must be DIGITAL, PHYSICAL or SERVICE' }, { status: 400 })
  }

  try {
    const ghl = await getGHLClient()
    const product = await ghl.createProduct({
      name,
      productType,
      ...(body.description?.trim() ? { description: body.description.trim() } : {}),
    })
    return NextResponse.json({ product })
  } catch (e: unknown) {
    return crmError(e)
  }
}
