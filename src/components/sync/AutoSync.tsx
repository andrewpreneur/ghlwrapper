'use client'
import { useEffect } from 'react'
import { usePathname, useRouter } from 'next/navigation'

// Fires a CRM sync on every page load / navigation. The server endpoint throttles
// the heavier work (contacts + appointments ~60s, payments ~10min, subscriptions
// 24h) so calling it on each navigation is cheap. When a sync pulls a delta, the
// current route is refreshed so new/changed records appear without a manual reload.
//
// A module-level timestamp debounces rapid navigations within the same tab.
let lastFired = 0
const CLIENT_DEBOUNCE = 8000

export function AutoSync() {
  const router = useRouter()
  const pathname = usePathname()
  useEffect(() => {
    const now = Date.now()
    if (now - lastFired < CLIENT_DEBOUNCE) return
    lastFired = now
    const t = setTimeout(() => {
      fetch('/api/ghl/auto-sync', { method: 'POST' })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data && typeof data.changed === 'number' && data.changed > 0) {
            router.refresh()
          }
        })
        .catch(() => {})
    }, 800) // let the page paint first
    return () => clearTimeout(t)
  }, [pathname, router])
  return null
}
