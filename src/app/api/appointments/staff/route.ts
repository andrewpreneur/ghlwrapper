import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth/middleware'
import { listStaff } from '@/lib/ghl/users'

export const runtime = 'nodejs'

// GET /api/appointments/staff — GHL users for the reassign dropdown.
export async function GET(request: NextRequest) {
  const auth = requireAuth(request)
  if (auth instanceof NextResponse) return auth
  try {
    const staff = await listStaff()
    return NextResponse.json({ staff })
  } catch (err: unknown) {
    return NextResponse.json({ staff: [], error: (err as Error).message })
  }
}
