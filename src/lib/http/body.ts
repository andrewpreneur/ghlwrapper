import { NextRequest } from 'next/server'

// Robustly read a JSON object from a request body. Handles the common ways
// integration tools mangle payloads:
//  - normal JSON object            → used as-is
//  - double-encoded JSON string    → parsed again ("{\"name\":\"x\"}")
//  - wrapped under body/data/payload → unwrapped
// Returns the object plus the raw top-level keys (for diagnostics).
export async function readJsonBody(
  request: NextRequest
): Promise<{ obj: Record<string, unknown>; keys: string[] }> {
  const text = await request.text().catch(() => '')
  if (!text || !text.trim()) return { obj: {}, keys: [] }

  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    // Not JSON — try URL-encoded form data (some tools default to this).
    try {
      const form = new URLSearchParams(text)
      const o: Record<string, unknown> = {}
      for (const [k, v] of form) o[k] = v
      if (Object.keys(o).length > 0) return { obj: o, keys: Object.keys(o) }
    } catch { /* ignore */ }
    return { obj: {}, keys: [] }
  }
  // Double-encoded: the body was a JSON string containing JSON.
  if (typeof parsed === 'string') {
    try { parsed = JSON.parse(parsed) } catch { /* leave as string */ }
  }
  if (!parsed || typeof parsed !== 'object') return { obj: {}, keys: [] }

  let obj = parsed as Record<string, unknown>
  const keys = Object.keys(obj)
  // Some tools nest the real payload one level down.
  for (const wrapper of ['body', 'data', 'payload']) {
    const inner = obj[wrapper]
    if (inner && typeof inner === 'object' && !Array.isArray(inner)) {
      // Only unwrap if the wrapper looks like the actual payload.
      obj = inner as Record<string, unknown>
      break
    }
  }
  return { obj, keys }
}
