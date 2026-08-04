'use client'
import { useEffect, useRef, useState } from 'react'
import { motion } from 'motion/react'
import { toast } from 'sonner'
import { Loader2, Play, Search, X } from 'lucide-react'

interface ContactRow {
  id: string
  first_name: string | null
  last_name: string | null
  email: string | null
  ghl_contact_id: string | null
}

const MAX_CONTACTS = 100

const contactName = (c: ContactRow) =>
  [c.first_name, c.last_name].filter(Boolean).join(' ') || c.email || 'Unnamed contact'

export function RunModal({ flowId, onClose, onStarted }: {
  flowId: string
  onClose: () => void
  onStarted: () => void
}) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<ContactRow[]>([])
  const [searching, setSearching] = useState(false)
  const [selected, setSelected] = useState<ContactRow[]>([])
  const [running, setRunning] = useState(false)
  const seq = useRef(0)

  // Debounced contact search.
  useEffect(() => {
    const mySeq = ++seq.current
    const t = setTimeout(async () => {
      setSearching(true)
      try {
        const r = await fetch(`/api/contacts?search=${encodeURIComponent(query.trim())}`)
        const d = await r.json()
        if (seq.current !== mySeq) return
        if (!r.ok) throw new Error(d.error || 'Search failed')
        setResults((d.contacts || []) as ContactRow[])
      } catch (e: unknown) {
        if (seq.current === mySeq) toast.error((e as Error).message)
      } finally {
        if (seq.current === mySeq) setSearching(false)
      }
    }, 300)
    return () => clearTimeout(t)
  }, [query])

  function toggle(c: ContactRow) {
    if (!c.ghl_contact_id) return
    setSelected((prev) => {
      if (prev.some((x) => x.id === c.id)) return prev.filter((x) => x.id !== c.id)
      if (prev.length >= MAX_CONTACTS) {
        toast.error(`You can run a flow for up to ${MAX_CONTACTS} contacts at a time.`)
        return prev
      }
      return [...prev, c]
    })
  }

  async function run() {
    if (selected.length === 0 || running) return
    setRunning(true)
    try {
      const r = await fetch(`/api/flows/${flowId}/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contactIds: selected.map((c) => c.id) }),
      })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || 'Could not start the flow')
      const started = Number(d.started) || 0
      const skipped = Number(d.skipped) || 0
      toast.success(
        `Started ${started} run${started === 1 ? '' : 's'}${skipped ? ` · ${skipped} skipped` : ''}`
      )
      onStarted()
    } catch (e: unknown) {
      toast.error((e as Error).message)
      setRunning(false)
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 8 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.96, y: 8 }}
        transition={{ duration: 0.15 }}
        className="flex max-h-[85vh] w-full max-w-md flex-col rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-gray-100 p-5">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">Run flow</h2>
            <p className="text-xs text-gray-500">Pick the contacts this flow should run for.</p>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-3 p-5">
          {selected.length > 0 && (
            <div className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto">
              {selected.map((c) => (
                <span
                  key={c.id}
                  className="inline-flex items-center gap-1 rounded-full bg-gray-900 py-1 pl-2.5 pr-1.5 text-xs font-medium text-white"
                >
                  {contactName(c)}
                  <button
                    onClick={() => setSelected((prev) => prev.filter((x) => x.id !== c.id))}
                    className="rounded-full p-0.5 hover:bg-white/20"
                    aria-label={`Remove ${contactName(c)}`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}

          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search contacts by name, email, or phone…"
              className="w-full rounded-lg border border-gray-300 py-2 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-gray-900"
            />
          </div>

          <div className="min-h-0 flex-1 divide-y divide-gray-50 overflow-y-auto rounded-lg border border-gray-100">
            {searching ? (
              <div className="flex items-center justify-center gap-2 py-8 text-sm text-gray-400">
                <Loader2 className="h-4 w-4 animate-spin" /> Searching…
              </div>
            ) : results.length === 0 ? (
              <p className="py-8 text-center text-sm text-gray-400">No contacts found.</p>
            ) : (
              results.map((c) => {
                const linked = !!c.ghl_contact_id
                const isSelected = selected.some((x) => x.id === c.id)
                return (
                  <button
                    key={c.id}
                    onClick={() => toggle(c)}
                    disabled={!linked}
                    className={`flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left disabled:cursor-not-allowed disabled:opacity-60 ${
                      isSelected ? 'bg-gray-50' : 'hover:bg-gray-50'
                    }`}
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-gray-800">{contactName(c)}</span>
                      {c.email && <span className="block truncate text-xs text-gray-400">{c.email}</span>}
                    </span>
                    {!linked ? (
                      <span className="shrink-0 text-[10px] uppercase tracking-wide text-gray-400">Not in CRM</span>
                    ) : (
                      <span
                        className={`flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded border text-white ${
                          isSelected ? 'border-gray-900 bg-gray-900' : 'border-gray-300 bg-white'
                        }`}
                      >
                        {isSelected && (
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" className="h-3 w-3">
                            <path d="M20 6L9 17l-5-5" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        )}
                      </span>
                    )}
                  </button>
                )
              })
            )}
          </div>

          <button
            onClick={run}
            disabled={selected.length === 0 || running}
            className="btn-elevated inline-flex w-full items-center justify-center gap-2 rounded-lg bg-gray-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-black disabled:cursor-not-allowed disabled:opacity-50"
          >
            {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            Run flow for {selected.length} contact{selected.length === 1 ? '' : 's'}
          </button>
        </div>
      </motion.div>
    </motion.div>
  )
}
