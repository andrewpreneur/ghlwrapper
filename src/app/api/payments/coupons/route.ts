import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth/middleware'
import { getGHLClient } from '@/lib/ghl/getClient'

export const runtime = 'nodejs'

// Coupon management for the active location (GHL Payments coupons).
export async function GET(request: NextRequest) {
  const auth = requireAuth(request)
  if (auth instanceof NextResponse) return auth
  try {
    const ghl = await getGHLClient()
    return NextResponse.json({ coupons: await ghl.getCoupons() })
  } catch (e) {
    return NextResponse.json({ coupons: [], error: (e as Error).message })
  }
}

// POST — create a coupon. Body: { name, code, discountType, discountValue, startDate, endDate?, ... }
export async function POST(request: NextRequest) {
  const auth = requireAuth(request)
  if (auth instanceof NextResponse) return auth
  if (auth.role !== 'Admin') return NextResponse.json({ error: 'Admin only' }, { status: 403 })
  try {
    const body = await request.json()
    const ghl = await getGHLClient()
    return NextResponse.json({ success: true, coupon: await ghl.createCoupon(body) })
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 })
  }
}

// PUT — update a coupon. Body: { id, ...fields }
export async function PUT(request: NextRequest) {
  const auth = requireAuth(request)
  if (auth instanceof NextResponse) return auth
  if (auth.role !== 'Admin') return NextResponse.json({ error: 'Admin only' }, { status: 403 })
  try {
    const body = await request.json()
    const ghl = await getGHLClient()
    return NextResponse.json({ success: true, coupon: await ghl.updateCoupon(body) })
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 })
  }
}

// DELETE — remove a coupon. ?id=
export async function DELETE(request: NextRequest) {
  const auth = requireAuth(request)
  if (auth instanceof NextResponse) return auth
  if (auth.role !== 'Admin') return NextResponse.json({ error: 'Admin only' }, { status: 403 })
  try {
    const id = new URL(request.url).searchParams.get('id')
    if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 })
    const ghl = await getGHLClient()
    return NextResponse.json({ success: true, result: await ghl.deleteCoupon(id) })
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 })
  }
}
