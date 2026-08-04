import { NextRequest, NextResponse } from 'next/server'
import { syncGhlContacts } from '@/lib/ghl/provision'

export const runtime = 'nodejs'

export async function POST(_request: NextRequest) {
  try {
    const result = await syncGhlContacts()
    return NextResponse.json({ success: true, ...result })
  } catch (error: unknown) {
    console.error('GHL sync error:', error)
    return NextResponse.json({ error: (error as Error).message }, { status: 500 })
  }
}
