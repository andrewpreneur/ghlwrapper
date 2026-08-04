'use client'
import { useState } from 'react'
import { ExternalLink, Zap, ChevronDown } from 'lucide-react'

interface CrmLink { key: string; label: string; url: string }

// Context-aware CRM deep-link launcher. Resolves {LOCATIONID} server-side.
// Opens the right CRM screen in a new tab — we don't rebuild CRM features.
export function CrmQuickActions({
  context, contactId, eventId, label = 'CRM Quick Actions',
}: { context: 'contact' | 'appointment' | 'dashboard'; contactId?: string; eventId?: string; label?: string }) {
  const [open, setOpen] = useState(false)
  const [links, setLinks] = useState<CrmLink[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [connected, setConnected] = useState(true)

  async function load() {
    if (links) { setOpen((v) => !v); return }
    setLoading(true)
    try {
      const params = new URLSearchParams({ context })
      if (contactId) params.set('contactId', contactId)
      if (eventId) params.set('eventId', eventId)
      const r = await fetch(`/api/crm/links?${params}`)
      const d = await r.json()
      setConnected(d.connected)
      // Chat lives in-app now — never surface CRM conversation/chat deep links,
      // even if stale rows still exist in the DB.
      const chatLike = /conversation|chat|message/i
      setLinks(((d.links || []) as CrmLink[]).filter(
        (l) => !chatLike.test(l.key) && !chatLike.test(l.label)
      ))
      setOpen(true)
    } finally { setLoading(false) }
  }

  return (
    // Hidden on phones (iPhone view), shown on tablets and up.
    <div className="relative hidden md:inline-block">
      <button
        onClick={load}
        disabled={loading}
        className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60"
      >
        <Zap className="h-3.5 w-3.5 text-orange-500" /> {label}
        <ChevronDown className="h-3.5 w-3.5 text-gray-400" />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute right-0 z-20 mt-1 w-60 rounded-xl border border-gray-200 bg-white py-1 shadow-lg">
            {!connected && (
              <p className="px-3 py-2 text-xs text-amber-600">CRM not connected — links may be incomplete.</p>
            )}
            {(links || []).length === 0 ? (
              <p className="px-3 py-2 text-xs text-gray-400">No links configured.</p>
            ) : (
              (links || []).map((l) => (
                <a
                  key={l.key}
                  href={l.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setOpen(false)}
                  className="flex items-center justify-between gap-2 px-3 py-2 text-sm text-gray-700 hover:bg-gray-50"
                >
                  {l.label}
                  <ExternalLink className="h-3.5 w-3.5 text-gray-400" />
                </a>
              ))
            )}
          </div>
        </>
      )}
    </div>
  )
}
