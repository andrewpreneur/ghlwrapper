import { NextResponse } from 'next/server'

// Map a thrown CRM error to a JSON response for the conversations endpoints.
// - "CRM not connected" / bad credentials → 400 with notConnected so the UI
//   can show the "Connect your CRM in Settings" empty state.
// - Real CRM 4xx errors keep their status and message (client-fixable).
// - Everything else → 500.
export function crmErrorResponse(err: unknown): NextResponse {
  const message = err instanceof Error ? err.message : 'Unexpected error'
  const status = (err as { status?: number })?.status

  if (/not connected|credentials incomplete|reconnect in settings/i.test(message)) {
    return NextResponse.json({ error: message, notConnected: true }, { status: 400 })
  }
  if (typeof status === 'number' && status >= 400 && status < 500) {
    return NextResponse.json({ error: message }, { status })
  }
  return NextResponse.json({ error: message }, { status: 500 })
}
