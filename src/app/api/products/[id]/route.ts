import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth/middleware'
import { getGHLClient } from '@/lib/ghl/getClient'

export const runtime = 'nodejs'

const PRODUCT_TYPES = ['DIGITAL', 'PHYSICAL', 'SERVICE'] as const

function crmError(e: unknown): NextResponse {
  const msg = (e as Error)?.message || 'CRM request failed'
  if (/not connected|credentials incomplete/i.test(msg)) {
    return NextResponse.json({ error: msg, notConnected: true }, { status: 400 })
  }
  const status = (e as { status?: number })?.status
  if (status === 404) return NextResponse.json({ error: 'Product not found' }, { status: 404 })
  return NextResponse.json({ error: msg }, { status: status && status >= 400 && status < 500 ? 400 : 502 })
}

// GET /api/products/:id — one product + its prices
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = requireAuth(request)
  if (auth instanceof NextResponse) return auth
  const { id } = await params

  try {
    const ghl = await getGHLClient()
    const product = await ghl.getProduct(id)
    // Prices are secondary — a failure here shouldn't hide the product itself.
    let prices: Record<string, unknown>[] = []
    try {
      prices = await ghl.getProductPrices(id)
    } catch {
      /* non-fatal */
    }
    return NextResponse.json({ product, prices })
  } catch (e: unknown) {
    return crmError(e)
  }
}

// PATCH /api/products/:id — update name / productType / description.
// The CRM's update is a PUT that expects the full core fields, so we merge the
// patch over the existing product before sending.
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = requireAuth(request)
  if (auth instanceof NextResponse) return auth
  const { id } = await params

  let body: { name?: string; productType?: string; description?: string }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  if (body.name !== undefined && !body.name.trim()) {
    return NextResponse.json({ error: 'Product name cannot be empty' }, { status: 400 })
  }
  const productType = body.productType?.trim().toUpperCase()
  if (productType && !PRODUCT_TYPES.includes(productType as (typeof PRODUCT_TYPES)[number])) {
    return NextResponse.json({ error: 'productType must be DIGITAL, PHYSICAL or SERVICE' }, { status: 400 })
  }

  try {
    const ghl = await getGHLClient()
    const existing = (await ghl.getProduct(id)) as Record<string, unknown>
    const updated = await ghl.updateProduct(id, {
      name: body.name?.trim() ?? existing.name,
      productType: productType ?? existing.productType,
      description: body.description !== undefined ? body.description.trim() : existing.description,
      ...(existing.image ? { image: existing.image } : {}),
    })
    return NextResponse.json({ product: updated })
  } catch (e: unknown) {
    return crmError(e)
  }
}

// DELETE /api/products/:id — remove the product from the CRM
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = requireAuth(request)
  if (auth instanceof NextResponse) return auth
  const { id } = await params

  try {
    const ghl = await getGHLClient()
    await ghl.deleteProduct(id)
    return NextResponse.json({ success: true })
  } catch (e: unknown) {
    return crmError(e)
  }
}
