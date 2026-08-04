import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth/middleware'
import { isSuperAdmin } from '@/lib/clinics/context'
import { getClinicFeatures, setClinicFeatures } from '@/lib/features'

export const runtime = 'nodejs'

type Params = { params: Promise<{ id: string }> }

// GET /api/clinics/:id/features — feature switches for a specific location (super admin)
export async function GET(request: NextRequest, { params }: Params) {
  const auth = requireAuth(request)
  if (auth instanceof NextResponse) return auth
  if (!isSuperAdmin(auth.email)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const { id } = await params

  const features = await getClinicFeatures(id)
  return NextResponse.json({ features })
}

// PATCH /api/clinics/:id/features — body { [featureKey]: boolean } (super admin)
export async function PATCH(request: NextRequest, { params }: Params) {
  const auth = requireAuth(request)
  if (auth instanceof NextResponse) return auth
  if (!isSuperAdmin(auth.email)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const { id } = await params

  let body: Record<string, unknown>
  try { body = await request.json() } catch { return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 }) }

  const features = await setClinicFeatures(id, body as Record<string, boolean>)
  return NextResponse.json({ features })
}
