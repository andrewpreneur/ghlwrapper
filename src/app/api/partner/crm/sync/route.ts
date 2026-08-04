import { NextRequest, NextResponse } from 'next/server'
import { partnerKeyValid } from '@/lib/auth/partner'
import { syncGhlContacts } from '@/lib/ghl/provision'

export const runtime = 'nodejs'

// POST /api/partner/crm/sync — pull & dedupe CRM contacts into contacts.
// Requires the CRM to be connected first (see /api/partner/crm/connect).
export async function POST(request: NextRequest) {
  if (!partnerKeyValid(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const result = await syncGhlContacts()
    return NextResponse.json({ success: true, ...result })
  } catch (err: unknown) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 })
  }
}
