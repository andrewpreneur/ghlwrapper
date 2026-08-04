'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { motion, AnimatePresence } from 'motion/react'
import { toast } from 'sonner'
import {
  Workflow as WorkflowIcon, FileText, UserPlus, Search, X, ChevronDown, ChevronRight,
  ChevronLeft, Loader2, Plug, Inbox, Mail, Calendar, Zap, Plus, Trash2, ArrowUpRight,
} from 'lucide-react'

// ── Types ─────────────────────────────────────────────────────
interface Workflow {
  id: string
  name: string
  status: string // 'published' | 'draft'
  version?: number
  createdAt?: string
  updatedAt?: string
}
interface FormItem { id: string; name: string; locationId?: string }
interface Submission {
  id: string
  contactId?: string
  name?: string
  email?: string
  formId?: string
  createdAt?: string
  others?: Record<string, unknown>
}
interface ContactRow {
  id: string
  first_name: string | null
  last_name: string | null
  email: string | null
  ghl_contact_id: string | null
}
interface FlowListItem {
  id: string
  name: string
  status: 'draft' | 'active'
  total_runs: number | string
  active_runs: number | string
  updated_at: string
}

const PAGE_SIZE = 20

const fmtDate = (d: string | null | undefined) =>
  d ? new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—'
const fmtDateTime = (d: string | null | undefined) =>
  d ? new Date(d).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—'

function StatusBadge({ status }: { status: string | null | undefined }) {
  const s = (status || '').toLowerCase()
  const cls = s === 'published' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'
  return (
    <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium capitalize ${cls}`}>
      {status || 'unknown'}
    </span>
  )
}

function Skeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4 space-y-3">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-3 animate-pulse">
          <div className="h-4 flex-1 rounded bg-gray-100" />
          <div className="h-4 w-20 rounded bg-gray-100" />
          <div className="h-4 w-24 rounded bg-gray-100" />
        </div>
      ))}
    </div>
  )
}

function Empty({ icon: Icon, title, text }: { icon: typeof Inbox; title: string; text: string }) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white px-6 py-12 text-center">
      <Icon className="mx-auto h-8 w-8 text-gray-300" />
      <p className="mt-2 text-sm font-medium text-gray-700">{title}</p>
      <p className="mt-1 text-sm text-gray-400">{text}</p>
    </div>
  )
}

function NotConnected() {
  return (
    <div className="rounded-xl border border-gray-200 bg-white px-6 py-12 text-center">
      <Plug className="mx-auto h-8 w-8 text-gray-300" />
      <p className="mt-2 text-sm font-medium text-gray-700">Your CRM isn&apos;t connected</p>
      <p className="mt-1 text-sm text-gray-400">Connect your CRM in Settings to see workflows and forms.</p>
      <Link
        href="/settings/ghl"
        className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-black"
      >
        Connect your CRM in Settings
      </Link>
    </div>
  )
}

// ── Main client ───────────────────────────────────────────────
export function AutomationClient() {
  const [tab, setTab] = useState<'flows' | 'workflows' | 'forms'>('flows')
  const [notConnected, setNotConnected] = useState(false)

  const tabs = [
    { key: 'flows', label: 'Flows', icon: Zap },
    { key: 'workflows', label: 'Workflows', icon: WorkflowIcon },
    { key: 'forms', label: 'Forms', icon: FileText },
  ] as const

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
          <WorkflowIcon className="h-6 w-6 text-[#171717]" /> Automation
        </h1>
        <p className="text-sm text-gray-500 mt-0.5">Flows, CRM workflows, and form submissions for this location.</p>
      </div>

      <div className="flex items-center gap-1 border-b border-gray-200 overflow-x-auto">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-sm font-medium border-b-2 -mb-px whitespace-nowrap ${
              tab === t.key ? 'border-gray-900 text-gray-900' : 'border-transparent text-gray-500 hover:text-gray-800'
            }`}
          >
            <t.icon className="h-4 w-4" /> {t.label}
          </button>
        ))}
      </div>

      {notConnected && tab !== 'flows' ? (
        <NotConnected />
      ) : (
        <AnimatePresence mode="wait">
          <motion.div
            key={tab}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.15 }}
          >
            {tab === 'flows'
              ? <FlowsTab />
              : tab === 'workflows'
                ? <WorkflowsTab onNotConnected={() => setNotConnected(true)} />
                : <FormsTab onNotConnected={() => setNotConnected(true)} />}
          </motion.div>
        </AnimatePresence>
      )}
    </div>
  )
}

// ── Flows tab (native automations) ────────────────────────────
function FlowStatusPill({ status }: { status: 'draft' | 'active' }) {
  return status === 'active' ? (
    <span className="inline-block rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-700">Active</span>
  ) : (
    <span className="inline-block rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-600">Draft</span>
  )
}

function FlowsTab() {
  const [flows, setFlows] = useState<FlowListItem[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [showNew, setShowNew] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const r = await fetch('/api/flows')
        const d = await r.json()
        if (cancelled) return
        if (!r.ok) throw new Error(d.error || 'Could not load flows')
        setFlows((d.flows || []) as FlowListItem[])
      } catch (e: unknown) {
        if (!cancelled) toast.error((e as Error).message)
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => { cancelled = true }
  }, [])

  async function toggleStatus(f: FlowListItem) {
    const status = f.status === 'active' ? 'draft' : 'active'
    setBusyId(f.id)
    try {
      const r = await fetch(`/api/flows/${f.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || 'Could not update the flow')
      setFlows((prev) => prev?.map((x) => (x.id === f.id ? { ...x, status } : x)) ?? prev)
    } catch (e: unknown) {
      toast.error((e as Error).message)
    } finally {
      setBusyId(null)
    }
  }

  async function remove(f: FlowListItem) {
    if (!window.confirm(`Delete “${f.name}”? This also removes its run history.`)) return
    setBusyId(f.id)
    try {
      const r = await fetch(`/api/flows/${f.id}`, { method: 'DELETE' })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || 'Could not delete the flow')
      setFlows((prev) => prev?.filter((x) => x.id !== f.id) ?? prev)
      toast.success('Flow deleted')
    } catch (e: unknown) {
      toast.error((e as Error).message)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <p className="text-sm text-gray-500">
          Flows are automations you build and run right here — no CRM workflow needed.
        </p>
        <button
          onClick={() => setShowNew(true)}
          className="btn-elevated inline-flex items-center gap-1.5 rounded-lg bg-gray-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-black"
        >
          <Plus className="h-4 w-4" /> New Flow
        </button>
      </div>

      {loading ? (
        <Skeleton rows={5} />
      ) : !flows || flows.length === 0 ? (
        <Empty icon={Zap} title="No flows yet" text="Build your own automations — no CRM workflow needed." />
      ) : (
        <div className="rounded-xl border border-gray-200 bg-white overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="bg-gray-50 text-left text-xs uppercase text-gray-500">
                <th className="px-4 py-2.5">Flow</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Runs</th>
                <th className="px-4 py-2.5">Updated</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {flows.map((f) => {
                const total = Number(f.total_runs) || 0
                const active = Number(f.active_runs) || 0
                return (
                  <tr key={f.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3">
                      <Link href={`/automation/flows/${f.id}`} className="font-medium text-gray-800 hover:underline">
                        {f.name}
                      </Link>
                    </td>
                    <td className="px-4 py-3"><FlowStatusPill status={f.status} /></td>
                    <td className="px-4 py-3 text-gray-500 whitespace-nowrap">
                      {total} total{active > 0 && <span className="text-amber-600"> · {active} active</span>}
                    </td>
                    <td className="px-4 py-3 text-gray-500 whitespace-nowrap">{fmtDate(f.updated_at)}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        <Link
                          href={`/automation/flows/${f.id}`}
                          className="inline-flex items-center gap-1 rounded-lg bg-gray-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-black"
                        >
                          Open <ArrowUpRight className="h-3.5 w-3.5" />
                        </Link>
                        <button
                          onClick={() => toggleStatus(f)}
                          disabled={busyId === f.id}
                          className="inline-flex items-center rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-50"
                        >
                          {f.status === 'active' ? 'Deactivate' : 'Activate'}
                        </button>
                        <button
                          onClick={() => remove(f)}
                          disabled={busyId === f.id}
                          aria-label={`Delete ${f.name}`}
                          className="inline-flex items-center rounded-lg border border-gray-200 bg-white p-1.5 text-gray-400 hover:border-red-200 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      <AnimatePresence>
        {showNew && <NewFlowModal onClose={() => setShowNew(false)} />}
      </AnimatePresence>
    </div>
  )
}

function NewFlowModal({ onClose }: { onClose: () => void }) {
  const router = useRouter()
  const [name, setName] = useState('')
  const [creating, setCreating] = useState(false)

  async function create() {
    const trimmed = name.trim()
    if (!trimmed || creating) return
    setCreating(true)
    try {
      const r = await fetch('/api/flows', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: trimmed }),
      })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || 'Could not create the flow')
      router.push(`/automation/flows/${d.flow.id}`)
    } catch (e: unknown) {
      toast.error((e as Error).message)
      setCreating(false)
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
        className="w-full max-w-sm rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-gray-100 p-5">
          <h2 className="text-lg font-semibold text-gray-900">New flow</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X className="h-5 w-5" /></button>
        </div>
        <div className="p-5 space-y-4">
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-gray-700">Flow name</span>
            <input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') create() }}
              placeholder="e.g. New lead follow-up"
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-gray-900"
            />
          </label>
          <button
            onClick={create}
            disabled={!name.trim() || creating}
            className="btn-elevated inline-flex w-full items-center justify-center gap-2 rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-black disabled:cursor-not-allowed disabled:opacity-50"
          >
            {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Zap className="h-4 w-4" />}
            Create flow
          </button>
        </div>
      </motion.div>
    </motion.div>
  )
}

// ── Workflows tab ─────────────────────────────────────────────
function WorkflowsTab({ onNotConnected }: { onNotConnected: () => void }) {
  const [workflows, setWorkflows] = useState<Workflow[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [picker, setPicker] = useState<Workflow | null>(null)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const r = await fetch('/api/automation/workflows')
        const d = await r.json()
        if (cancelled) return
        if (!r.ok) {
          if (d.notConnected) { onNotConnected(); return }
          throw new Error(d.error || 'Could not load workflows')
        }
        setWorkflows(d.workflows || [])
      } catch (e: unknown) {
        if (!cancelled) toast.error((e as Error).message)
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => { cancelled = true }
  }, [onNotConnected])

  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-500">
        Workflows run in your CRM. Adding a contact enrolls them in the workflow.
      </p>

      {loading ? (
        <Skeleton rows={6} />
      ) : !workflows || workflows.length === 0 ? (
        <Empty icon={WorkflowIcon} title="No workflows yet" text="Create workflows in your CRM and they will show up here." />
      ) : (
        <div className="rounded-xl border border-gray-200 bg-white overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="bg-gray-50 text-left text-xs uppercase text-gray-500">
                <th className="px-4 py-2.5">Workflow</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Updated</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {workflows.map((w) => (
                <tr key={w.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 font-medium text-gray-800">{w.name}</td>
                  <td className="px-4 py-3"><StatusBadge status={w.status} /></td>
                  <td className="px-4 py-3 text-gray-500">{fmtDate(w.updatedAt || w.createdAt)}</td>
                  <td className="px-4 py-3 text-right">
                    <button
                      onClick={() => setPicker(w)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-gray-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-black"
                    >
                      <UserPlus className="h-3.5 w-3.5" /> Add contact
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <AnimatePresence>
        {picker && <ContactPickerModal workflow={picker} onClose={() => setPicker(null)} />}
      </AnimatePresence>
    </div>
  )
}

// ── Contact picker modal ──────────────────────────────────────
function ContactPickerModal({ workflow, onClose }: { workflow: Workflow; onClose: () => void }) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<ContactRow[]>([])
  const [searching, setSearching] = useState(false)
  const [addingId, setAddingId] = useState<string | null>(null)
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

  async function pick(c: ContactRow) {
    if (!c.ghl_contact_id) return
    setAddingId(c.id)
    try {
      const r = await fetch('/api/automation/workflows/trigger', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ workflowId: workflow.id, ghlContactId: c.ghl_contact_id, action: 'add' }),
      })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || 'Could not add contact')
      toast.success('Contact added to workflow')
      onClose()
    } catch (e: unknown) {
      toast.error((e as Error).message)
    } finally {
      setAddingId(null)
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
        className="w-full max-w-md rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-gray-100 p-5">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-gray-900">Add contact</h2>
            <p className="text-xs text-gray-500 truncate">Enroll a contact in “{workflow.name}”</p>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X className="h-5 w-5" /></button>
        </div>

        <div className="p-5 space-y-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search contacts by name, email, or phone…"
              className="w-full rounded-lg border border-gray-300 pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-gray-900"
            />
          </div>

          <div className="max-h-72 overflow-y-auto divide-y divide-gray-50 rounded-lg border border-gray-100">
            {searching ? (
              <div className="flex items-center justify-center gap-2 py-8 text-sm text-gray-400">
                <Loader2 className="h-4 w-4 animate-spin" /> Searching…
              </div>
            ) : results.length === 0 ? (
              <p className="py-8 text-center text-sm text-gray-400">No contacts found.</p>
            ) : (
              results.map((c) => {
                const name = [c.first_name, c.last_name].filter(Boolean).join(' ') || c.email || 'Unnamed contact'
                const linked = !!c.ghl_contact_id
                return (
                  <button
                    key={c.id}
                    onClick={() => pick(c)}
                    disabled={!linked || addingId !== null}
                    className="w-full flex items-center justify-between gap-3 px-3 py-2.5 text-left hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <span className="min-w-0">
                      <span className="block text-sm font-medium text-gray-800 truncate">{name}</span>
                      {c.email && <span className="block text-xs text-gray-400 truncate">{c.email}</span>}
                    </span>
                    {addingId === c.id ? (
                      <Loader2 className="h-4 w-4 shrink-0 animate-spin text-gray-900" />
                    ) : linked ? (
                      <UserPlus className="h-4 w-4 shrink-0 text-[#171717]" />
                    ) : (
                      <span className="shrink-0 text-[10px] uppercase tracking-wide text-gray-400">Not in CRM</span>
                    )}
                  </button>
                )
              })
            )}
          </div>
        </div>
      </motion.div>
    </motion.div>
  )
}

// ── Forms tab (master / detail) ───────────────────────────────
function FormsTab({ onNotConnected }: { onNotConnected: () => void }) {
  const [forms, setForms] = useState<FormItem[] | null>(null)
  const [loadingForms, setLoadingForms] = useState(true)
  const [selected, setSelected] = useState<FormItem | null>(null)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const r = await fetch('/api/automation/forms')
        const d = await r.json()
        if (cancelled) return
        if (!r.ok) {
          if (d.notConnected) { onNotConnected(); return }
          throw new Error(d.error || 'Could not load forms')
        }
        const list = (d.forms || []) as FormItem[]
        setForms(list)
        if (list.length > 0) setSelected(list[0])
      } catch (e: unknown) {
        if (!cancelled) toast.error((e as Error).message)
      } finally {
        if (!cancelled) setLoadingForms(false)
      }
    })()
    return () => { cancelled = true }
  }, [onNotConnected])

  if (loadingForms) return <Skeleton rows={6} />
  if (!forms || forms.length === 0) {
    return <Empty icon={FileText} title="No forms yet" text="Create forms in your CRM and their submissions will show up here." />
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-4 items-start">
      {/* Master: forms list */}
      <div className="rounded-xl border border-gray-200 bg-white p-2 lg:max-h-[540px] overflow-y-auto">
        <p className="px-3 pt-2 pb-1 text-xs font-medium uppercase tracking-wide text-gray-400">Forms</p>
        <div className="space-y-0.5">
          {forms.map((f) => (
            <button
              key={f.id}
              onClick={() => setSelected(f)}
              className={`w-full flex items-center gap-2 rounded-lg px-3 py-2 text-left text-sm ${
                selected?.id === f.id ? 'bg-gray-100 text-gray-900 font-medium' : 'text-gray-700 hover:bg-gray-50'
              }`}
            >
              <FileText className={`h-4 w-4 shrink-0 ${selected?.id === f.id ? 'text-gray-900' : 'text-gray-400'}`} />
              <span className="truncate">{f.name || 'Untitled form'}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Detail: submissions */}
      {selected ? (
        <SubmissionsPanel key={selected.id} form={selected} onNotConnected={onNotConnected} />
      ) : (
        <Empty icon={Inbox} title="Select a form" text="Choose a form on the left to see its submissions." />
      )}
    </div>
  )
}

function SubmissionsPanel({ form, onNotConnected }: { form: FormItem; onNotConnected: () => void }) {
  const [submissions, setSubmissions] = useState<Submission[]>([])
  const [loading, setLoading] = useState(true)
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState<number | null>(null)
  const [search, setSearch] = useState('')
  const [q, setQ] = useState('')
  const [expanded, setExpanded] = useState<string | null>(null)

  // Debounce the search box into the q param (resets to page 1).
  useEffect(() => {
    const t = setTimeout(() => { setQ(search.trim()); setPage(1) }, 350)
    return () => clearTimeout(t)
  }, [search])

  const load = useCallback(async (p: number, query: string) => {
    setLoading(true)
    try {
      const qs = new URLSearchParams({ formId: form.id, page: String(p), limit: String(PAGE_SIZE) })
      if (query) qs.set('q', query)
      const r = await fetch(`/api/automation/forms/submissions?${qs}`)
      const d = await r.json()
      if (!r.ok) {
        if (d.notConnected) { onNotConnected(); return }
        throw new Error(d.error || 'Could not load submissions')
      }
      setSubmissions((d.submissions || []) as Submission[])
      const metaTotal = Number((d.meta as Record<string, unknown> | undefined)?.total)
      setTotal(Number.isFinite(metaTotal) ? metaTotal : null)
      setExpanded(null)
    } catch (e: unknown) {
      toast.error((e as Error).message)
    } finally {
      setLoading(false)
    }
  }, [form.id, onNotConnected])

  useEffect(() => { load(page, q) }, [load, page, q])

  const hasNext = total !== null ? page * PAGE_SIZE < total : submissions.length === PAGE_SIZE

  return (
    <div className="space-y-3 min-w-0">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h2 className="text-base font-semibold text-gray-900 truncate">{form.name || 'Untitled form'}</h2>
        <div className="relative flex-1 min-w-[180px] max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search submissions…"
            className="w-full rounded-lg border border-gray-200 pl-9 pr-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-gray-900"
          />
        </div>
      </div>

      {loading ? (
        <Skeleton rows={5} />
      ) : submissions.length === 0 ? (
        <Empty
          icon={Inbox}
          title={q ? 'No matching submissions' : 'No submissions yet'}
          text={q ? 'Try a different search.' : 'Submissions to this form will show up here.'}
        />
      ) : (
        <div className="rounded-xl border border-gray-200 bg-white overflow-x-auto">
          <table className="w-full min-w-[480px] text-sm">
            <thead>
              <tr className="bg-gray-50 text-left text-xs uppercase text-gray-500">
                <th className="w-8 px-3 py-2.5" />
                <th className="px-4 py-2.5">Name</th>
                <th className="px-4 py-2.5">Email</th>
                <th className="px-4 py-2.5">Submitted</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {submissions.map((s) => {
                const open = expanded === s.id
                const fields = Object.entries(s.others || {}).filter(([k]) => !k.startsWith('__'))
                return (
                  <FragmentRow
                    key={s.id}
                    open={open}
                    onToggle={() => setExpanded(open ? null : s.id)}
                    submission={s}
                    fields={fields}
                  />
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination */}
      <div className="flex items-center justify-between">
        <p className="text-xs text-gray-400">
          Page {page}{total !== null ? ` · ${total} submission${total === 1 ? '' : 's'}` : ''}
        </p>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page <= 1 || loading}
            className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <ChevronLeft className="h-3.5 w-3.5" /> Prev
          </button>
          <button
            onClick={() => setPage((p) => p + 1)}
            disabled={!hasNext || loading}
            className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Next <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  )
}

function FragmentRow({ submission: s, fields, open, onToggle }: {
  submission: Submission
  fields: [string, unknown][]
  open: boolean
  onToggle: () => void
}) {
  return (
    <>
      <tr className="hover:bg-gray-50 cursor-pointer" onClick={onToggle}>
        <td className="px-3 py-2.5 text-gray-400">
          {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
        </td>
        <td className="px-4 py-2.5 font-medium text-gray-800">{s.name || '—'}</td>
        <td className="px-4 py-2.5 text-gray-600">
          {s.email ? <span className="inline-flex items-center gap-1.5"><Mail className="h-3.5 w-3.5 text-gray-300" />{s.email}</span> : '—'}
        </td>
        <td className="px-4 py-2.5 text-gray-500 whitespace-nowrap">
          <span className="inline-flex items-center gap-1.5"><Calendar className="h-3.5 w-3.5 text-gray-300" />{fmtDateTime(s.createdAt)}</span>
        </td>
      </tr>
      {open && (
        <tr className="bg-gray-50/60">
          <td />
          <td colSpan={3} className="px-4 py-3">
            {fields.length === 0 ? (
              <p className="text-xs text-gray-400">No additional fields on this submission.</p>
            ) : (
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2">
                {fields.map(([key, value]) => (
                  <div key={key} className="min-w-0">
                    <dt className="text-[11px] uppercase tracking-wide text-gray-400 truncate">{key.replace(/_/g, ' ')}</dt>
                    <dd className="text-sm text-gray-800 break-words">
                      {value === null || value === undefined || value === ''
                        ? '—'
                        : typeof value === 'object'
                          ? JSON.stringify(value)
                          : String(value)}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </td>
        </tr>
      )}
    </>
  )
}
