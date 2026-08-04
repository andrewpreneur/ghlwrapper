'use client'
import { useEffect } from 'react'

// Keeps the 15-minute access token alive and transparently recovers from an
// expired one, so users never hit a bare 401 mid-session (e.g. creating a
// contact). Two mechanisms:
//   1) Proactive: rotate the token via /api/auth/refresh on an interval (< TTL)
//      and when the tab regains focus.
//   2) Reactive: wrap fetch so any same-origin /api call that returns 401
//      triggers a single refresh + one retry.
// Concurrent refreshes are de-duped through one shared in-flight promise so
// token rotation can't race itself into a logout.
const REFRESH_INTERVAL_MS = 12 * 60 * 1000 // 12 min (< 15 min access TTL)

let inFlight: Promise<boolean> | null = null
function refreshOnce(base: typeof fetch): Promise<boolean> {
  if (!inFlight) {
    inFlight = base('/api/auth/refresh', { method: 'POST' })
      .then((r) => r.ok)
      .catch(() => false)
      .finally(() => { inFlight = null })
  }
  return inFlight
}

export function SessionKeeper() {
  useEffect(() => {
    const base = window.fetch.bind(window)

    // 1) Proactive keep-alive.
    const tick = () => { refreshOnce(base) }
    const id = setInterval(tick, REFRESH_INTERVAL_MS)
    const onVisible = () => { if (document.visibilityState === 'visible') tick() }
    document.addEventListener('visibilitychange', onVisible)

    // 2) Reactive: refresh + retry once on a 401 from our own API.
    const wrapped: typeof fetch = async (input, init) => {
      const res = await base(input, init)
      const url = typeof input === 'string' ? input : (input as Request).url || ''
      const isOwnApi = url.includes('/api/') && !url.includes('/api/auth/')
      // Only retry safe-to-replay calls (string URL → init body is a plain value).
      if (res.status === 401 && isOwnApi && typeof input === 'string') {
        const ok = await refreshOnce(base)
        if (ok) return base(input, init)
      }
      return res
    }
    window.fetch = wrapped

    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
      if (window.fetch === wrapped) window.fetch = base
    }
  }, [])
  return null
}
