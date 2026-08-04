import { NextRequest, NextResponse } from 'next/server'
import { requireAuth, requireRole } from '@/lib/auth/middleware'
import { getActiveClinicId } from '@/lib/clinics/context'
import { getClinicFeatures, setClinicFeatures } from '@/lib/features'

export const runtime = 'nodejs'

// GET /api/settings/features — feature switches for the active location
export async function GET(request: NextRequest) {
  const auth = requireAuth(request)
  if (auth instanceof NextResponse) return auth

  const clinicId = await getActiveClinicId()
  const features = await getClinicFeatures(clinicId)
  return NextResponse.json({ features })
}

// PATCH /api/settings/features — Admin-only, body { [featureKey]: boolean }
export async function PATCH(request: NextRequest) {
  const auth = requireRole(request, ['Admin'])
  if (auth instanceof NextResponse) return auth

  const clinicId = await getActiveClinicId()
  if (!clinicId) return NextResponse.json({ error: 'No active location' }, { status: 400 })

  let body: Record<string, unknown>
  try { body = await request.json() } catch { return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 }) }

  const features = await setClinicFeatures(clinicId, body as Record<string, boolean>)
  return NextResponse.json({ features })
}
