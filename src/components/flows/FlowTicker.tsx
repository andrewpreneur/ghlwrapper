'use client'
import { useEffect } from 'react'

// Advances due flow runs every 30s while the app is open. Waits inside flows
// are stored in the database, so runs survive reloads — this just wakes them.
export function FlowTicker() {
  useEffect(() => {
    let stopped = false
    const tick = () => {
      if (stopped || document.hidden) return
      fetch('/api/flows/tick', { method: 'POST' }).catch(() => {})
    }
    tick()
    const interval = setInterval(tick, 30_000)
    return () => { stopped = true; clearInterval(interval) }
  }, [])
  return null
}
