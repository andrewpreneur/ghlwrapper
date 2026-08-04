'use client'
import { useEffect, useRef, useState } from 'react'
import { motion } from 'motion/react'
import { toast } from 'sonner'
import {
  Check, ChevronDown, ChevronRight, Loader2, RefreshCw, X,
} from 'lucide-react'
import { ACTION_META_BY_TYPE } from '@/lib/flows/types'

interface RunRow {
  id: string
  status: 'running' | 'completed' | 'failed' | 'cancelled'
  error: string | null
  started_at: string
  finished_at: string | null
  next_run_at: string | null
  first_name: string | null
  last_name: string | null
  email: string | null
}
interface LogRow {
  run_id: string
  step_id: string
  action: string
  status: 'ok' | 'error'
  detail: string | null
  created_at: string
}

const fmtDateTime = (d: string | null | undefined) =>
  d ? new Date(d).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—'

/** "in 5m" / "in 2h" / "in 1d" for a future timestamp. */
function relFuture(d: string | null): string | null {
  if (!d) return null
  const diff = new Date(d).getTime() - Date.now()
  if (diff <= 0) return null
  const m = Math.max(1, Math.round(diff / 60_000))
  if (m < 60) return `in ${m}m`
  const h = Math.round(m / 60)
  if (h < 24) return `in ${h}h`
  return `in ${Math.round(h / 24)}d`
}

function RunStatusPill({ run }: { run: RunRow }) {
  const next = run.status === 'running' ? relFuture(run.next_run_at) : null
  const cls =
    run.status === 'completed' ? 'bg-emerald-100 text-emerald-700'
    : run.status === 'failed' ? 'bg-red-100 text-red-700'
    : run.status === 'cancelled' ? 'bg-gray-100 text-gray-500'
    : 'bg-amber-100 text-amber-700'
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium capitalize ${cls}`}>
      {run.status}
      {next && <span className="normal-case opacity-75">· next step {next}</span>}
    </span>
  )
}

export function RunsPanel({ flowId, onClose }: { flowId: string; onClose: () => void }) {
  const [runs, setRuns] = useState<RunRow[] | null>(null)
  const [logs, setLogs] = useState<LogRow[]>([])
  const [refreshing, setRefreshing] = useState(false)
  const [expanded, setExpanded] = useState<string | null>(null)

  const [refreshKey, setRefreshKey] = useState(0)
  const announceRef = useRef(false)

  // Initial load + auto-refresh every 10s while open. Manual refresh bumps refreshKey.
  useEffect(() => {
    let cancelled = false
    const tick = async () => {
      const announce = announceRef.current
      announceRef.current = false
      try {
        const r = await fetch(`/api/flows/${flowId}/runs`)
        const d = await r.json()
        if (cancelled) return
        if (!r.ok) throw new Error(d.error || 'Could not load runs')
        setRuns((d.runs || []) as RunRow[])
        setLogs((d.logs || []) as LogRow[])
      } catch (e: unknown) {
        if (!cancelled && announce) toast.error((e as Error).message)
      } finally {
        if (!cancelled && announce) setRefreshing(false)
      }
    }
    tick()
    const t = setInterval(tick, 10_000)
    return () => { cancelled = true; clearInterval(t) }
  }, [flowId, refreshKey])

  function refresh() {
    setRefreshing(true)
    announceRef.current = true
    setRefreshKey((k) => k + 1)
  }

  return (
    <>
      <motion.div
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
        className="fixed inset-0 z-40 bg-black/30"
        onClick={onClose}
      />
      <motion.aside
        initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }}
        transition={{ type: 'tween', duration: 0.22, ease: 'easeOut' }}
        className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-gray-100 p-5">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">Runs</h2>
            <p className="text-xs text-gray-500">Every time this flow ran for a contact.</p>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={refresh}
              disabled={refreshing}
              className="rounded-lg p-2 text-gray-400 hover:bg-gray-50 hover:text-gray-700 disabled:opacity-50"
              aria-label="Refresh runs"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
            <button onClick={onClose} className="rounded-lg p-2 text-gray-400 hover:bg-gray-50 hover:text-gray-700" aria-label="Close">
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {runs === null ? (
            <div className="flex items-center justify-center gap-2 py-16 text-sm text-gray-400">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading runs…
            </div>
          ) : runs.length === 0 ? (
            <p className="py-16 text-center text-sm text-gray-400">
              No runs yet. Hit “Run” and pick some contacts.
            </p>
          ) : (
            <div className="divide-y divide-gray-50">
              {runs.map((run) => {
                const open = expanded === run.id
                const name = [run.first_name, run.last_name].filter(Boolean).join(' ') || run.email || 'Contact'
                const runLogs = logs.filter((l) => l.run_id === run.id)
                return (
                  <div key={run.id}>
                    <button
                      onClick={() => setExpanded(open ? null : run.id)}
                      className="flex w-full items-center gap-3 px-5 py-3 text-left hover:bg-gray-50"
                    >
                      <span className="text-gray-400">
                        {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-gray-800">{name}</span>
                        <span className="block text-xs text-gray-400">Started {fmtDateTime(run.started_at)}</span>
                        {run.status === 'failed' && run.error && (
                          <span className="mt-0.5 block truncate text-xs text-red-600" title={run.error}>{run.error}</span>
                        )}
                      </span>
                      <RunStatusPill run={run} />
                    </button>

                    {open && (
                      <div className="bg-gray-50/60 px-5 py-3 pl-12">
                        {runLogs.length === 0 ? (
                          <p className="text-xs text-gray-400">No steps have run yet.</p>
                        ) : (
                          <ol className="space-y-2">
                            {runLogs.map((l, i) => (
                              <li key={`${l.run_id}-${l.step_id}-${i}`} className="flex items-start gap-2">
                                {l.status === 'ok' ? (
                                  <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-100">
                                    <Check className="h-2.5 w-2.5 text-emerald-700" />
                                  </span>
                                ) : (
                                  <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-red-100">
                                    <X className="h-2.5 w-2.5 text-red-700" />
                                  </span>
                                )}
                                <span className="min-w-0">
                                  <span className="block text-xs font-medium text-gray-700">
                                    {ACTION_META_BY_TYPE[l.action]?.label || l.action}
                                    <span className="ml-1.5 font-normal text-gray-400">{fmtDateTime(l.created_at)}</span>
                                  </span>
                                  {l.detail && <span className="block break-words text-xs text-gray-500">{l.detail}</span>}
                                </span>
                              </li>
                            ))}
                          </ol>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </motion.aside>
    </>
  )
}
