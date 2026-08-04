'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { motion } from 'motion/react'
import { toast } from 'sonner'
import {
  Plus,
  MoreHorizontal,
  Trophy,
  XCircle,
  RotateCcw,
  Trash2,
  Search,
  X,
  Cable,
  KanbanSquare,
  Loader2,
  User,
} from 'lucide-react'
import { Button } from '@/components/ui/button'

// ── Types ────────────────────────────────────────────────────────────────────

interface Stage {
  id: string
  name: string
  position: number
}

interface Pipeline {
  id: string
  name: string
  stages: Stage[]
}

type OppStatus = 'open' | 'won' | 'lost' | 'abandoned'

interface Opportunity {
  id: string
  name: string
  monetaryValue?: number
  status: OppStatus
  pipelineId: string
  pipelineStageId: string
  contact?: { id?: string; name?: string; email?: string; phone?: string } | null
  assignedTo?: string | null
  createdAt?: string
}

interface ContactResult {
  id: string
  first_name: string | null
  last_name: string | null
  email: string | null
  ghl_contact_id: string | null
}

// ── Helpers ──────────────────────────────────────────────────────────────────

const currency = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
})

function formatValue(v: number | undefined | null): string {
  return currency.format(Number(v) || 0)
}

const STATUS_STYLES: Record<OppStatus, { border: string; badge: string; label: string }> = {
  open: { border: 'border-l-transparent', badge: '', label: '' },
  won: { border: 'border-l-emerald-500', badge: 'bg-emerald-50 text-emerald-700', label: 'Won' },
  lost: { border: 'border-l-red-500', badge: 'bg-red-50 text-red-700', label: 'Lost' },
  abandoned: { border: 'border-l-gray-400', badge: 'bg-gray-100 text-gray-600', label: 'Abandoned' },
}

// ── Main component ───────────────────────────────────────────────────────────

export function OpportunitiesClient() {
  const [loading, setLoading] = useState(true)
  const [boardLoading, setBoardLoading] = useState(false)
  const [crmNotConnected, setCrmNotConnected] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [pipelines, setPipelines] = useState<Pipeline[]>([])
  const [activePipelineId, setActivePipelineId] = useState<string>('')
  const [opportunities, setOpportunities] = useState<Opportunity[]>([])

  const [showNew, setShowNew] = useState(false)
  const [openMenuId, setOpenMenuId] = useState<string | null>(null)
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [dragOverStageId, setDragOverStageId] = useState<string | null>(null)

  const fetchBoard = useCallback(async (pipelineId?: string, background = false) => {
    if (!background) {
      if (pipelineId) setBoardLoading(true)
      else setLoading(true)
    }
    try {
      const qs = pipelineId ? `?pipelineId=${encodeURIComponent(pipelineId)}` : ''
      const res = await fetch(`/api/opportunities${qs}`)
      const data = await res.json()
      if (!res.ok) {
        if (data.code === 'CRM_NOT_CONNECTED') {
          setCrmNotConnected(true)
          return
        }
        throw new Error(data.error || 'Could not load opportunities')
      }
      setCrmNotConnected(false)
      setLoadError(null)
      setPipelines((data.pipelines || []) as Pipeline[])
      setActivePipelineId((data.pipelineId as string) || '')
      setOpportunities((data.opportunities || []) as Opportunity[])
    } catch (e: unknown) {
      const msg = (e as Error).message || 'Could not load opportunities'
      if (background) toast.error(msg)
      else setLoadError(msg)
    } finally {
      setLoading(false)
      setBoardLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchBoard()
  }, [fetchBoard])

  // Close any open card menu on outside click.
  useEffect(() => {
    if (!openMenuId) return
    const close = () => setOpenMenuId(null)
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [openMenuId])

  const activePipeline = useMemo(
    () => pipelines.find((p) => p.id === activePipelineId) || null,
    [pipelines, activePipelineId]
  )

  const stages = useMemo(
    () => (activePipeline ? [...activePipeline.stages].sort((a, b) => a.position - b.position) : []),
    [activePipeline]
  )

  const totalValue = useMemo(
    () => opportunities.reduce((sum, o) => sum + (Number(o.monetaryValue) || 0), 0),
    [opportunities]
  )

  // ── Mutations (optimistic with revert) ─────────────────────────────────────

  async function patchOpportunity(
    id: string,
    body: Record<string, unknown>,
    apply: (o: Opportunity) => Opportunity,
    successMsg?: string
  ) {
    const previous = opportunities
    setOpportunities((opps) => opps.map((o) => (o.id === id ? apply(o) : o)))
    try {
      const res = await fetch(`/api/opportunities/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Update failed')
      if (successMsg) toast.success(successMsg)
    } catch (e: unknown) {
      setOpportunities(previous)
      toast.error((e as Error).message || 'Update failed')
    }
  }

  function moveToStage(id: string, stageId: string) {
    const opp = opportunities.find((o) => o.id === id)
    if (!opp || opp.pipelineStageId === stageId) return
    patchOpportunity(
      id,
      { pipelineId: activePipelineId, pipelineStageId: stageId },
      (o) => ({ ...o, pipelineStageId: stageId })
    )
  }

  function setStatus(id: string, status: OppStatus) {
    setOpenMenuId(null)
    const labels: Record<OppStatus, string> = {
      open: 'Opportunity reopened',
      won: 'Marked as won',
      lost: 'Marked as lost',
      abandoned: 'Marked as abandoned',
    }
    patchOpportunity(id, { status }, (o) => ({ ...o, status }), labels[status])
  }

  async function deleteOpportunity(id: string) {
    setOpenMenuId(null)
    const opp = opportunities.find((o) => o.id === id)
    if (!opp) return
    if (!window.confirm(`Delete "${opp.name}"? This cannot be undone.`)) return
    const previous = opportunities
    setOpportunities((opps) => opps.filter((o) => o.id !== id))
    try {
      const res = await fetch(`/api/opportunities/${id}`, { method: 'DELETE' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Delete failed')
      toast.success('Opportunity deleted')
    } catch (e: unknown) {
      setOpportunities(previous)
      toast.error((e as Error).message || 'Delete failed')
    }
  }

  // ── Render states ──────────────────────────────────────────────────────────

  if (loading) {
    return (
      <div className="p-6">
        <div className="flex items-center gap-2 text-gray-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span className="text-sm">Loading opportunities...</span>
        </div>
        <div className="mt-6 flex gap-4 overflow-hidden">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="w-[280px] shrink-0 space-y-3">
              <div className="h-10 rounded-xl bg-gray-100 animate-pulse" />
              <div className="h-24 rounded-xl bg-gray-100 animate-pulse" />
              <div className="h-24 rounded-xl bg-gray-100 animate-pulse" />
            </div>
          ))}
        </div>
      </div>
    )
  }

  if (crmNotConnected) {
    return (
      <div className="p-6">
        <h1 className="text-2xl font-bold text-gray-900">Opportunities</h1>
        <div className="mt-6 flex flex-col items-center justify-center rounded-xl border border-gray-200 bg-white p-12 text-center">
          <Cable className="h-10 w-10 text-gray-300" />
          <h2 className="mt-4 text-lg font-semibold text-gray-900">CRM not connected</h2>
          <p className="mt-1 max-w-sm text-sm text-gray-500">
            Connect your CRM in Settings to see your sales pipelines and opportunities.
          </p>
          <Link
            href="/settings/ghl"
            className="mt-5 inline-flex items-center rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            Connect your CRM in Settings
          </Link>
        </div>
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="p-6">
        <h1 className="text-2xl font-bold text-gray-900">Opportunities</h1>
        <div className="mt-6 flex flex-col items-center justify-center rounded-xl border border-gray-200 bg-white p-12 text-center">
          <h2 className="text-lg font-semibold text-gray-900">Could not load opportunities</h2>
          <p className="mt-1 max-w-sm text-sm text-gray-500">{loadError}</p>
          <Button className="mt-5" onClick={() => fetchBoard()}>
            Try again
          </Button>
        </div>
      </div>
    )
  }

  if (pipelines.length === 0) {
    return (
      <div className="p-6">
        <h1 className="text-2xl font-bold text-gray-900">Opportunities</h1>
        <div className="mt-6 flex flex-col items-center justify-center rounded-xl border border-gray-200 bg-white p-12 text-center">
          <KanbanSquare className="h-10 w-10 text-gray-300" />
          <h2 className="mt-4 text-lg font-semibold text-gray-900">No pipelines yet</h2>
          <p className="mt-1 max-w-sm text-sm text-gray-500">
            Create a pipeline in your CRM first, then your stages will appear here as a board.
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="flex h-full flex-col p-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Opportunities</h1>
          <p className="text-sm text-gray-500">
            {opportunities.length.toLocaleString()} opportunit{opportunities.length === 1 ? 'y' : 'ies'}
            {' · '}
            <span className="font-medium text-gray-700">{formatValue(totalValue)}</span> pipeline value
          </p>
        </div>
        <div className="flex items-center gap-2">
          {pipelines.length > 1 && (
            <select
              value={activePipelineId}
              onChange={(e) => fetchBoard(e.target.value)}
              className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              {pipelines.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          )}
          <Button size="sm" onClick={() => setShowNew(true)}>
            <Plus className="h-4 w-4" />
            New Opportunity
          </Button>
        </div>
      </div>

      {/* Board */}
      <div className="relative mt-5 flex-1">
        {boardLoading && (
          <div className="absolute inset-0 z-10 flex items-start justify-center rounded-xl bg-white/60 pt-16">
            <Loader2 className="h-6 w-6 animate-spin text-gray-400" />
          </div>
        )}
        <div className="flex h-full snap-x snap-mandatory gap-4 overflow-x-auto pb-4 md:snap-none">
          {stages.map((stage) => {
            const stageOpps = opportunities.filter((o) => o.pipelineStageId === stage.id)
            const stageValue = stageOpps.reduce((s, o) => s + (Number(o.monetaryValue) || 0), 0)
            const isOver = dragOverStageId === stage.id
            return (
              <div
                key={stage.id}
                onDragOver={(e) => {
                  e.preventDefault()
                  e.dataTransfer.dropEffect = 'move'
                  if (dragOverStageId !== stage.id) setDragOverStageId(stage.id)
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragOverStageId(null)
                }}
                onDrop={(e) => {
                  e.preventDefault()
                  setDragOverStageId(null)
                  const id = e.dataTransfer.getData('text/plain') || draggingId
                  if (id) moveToStage(id, stage.id)
                  setDraggingId(null)
                }}
                className={`flex w-[280px] min-w-[280px] shrink-0 snap-start flex-col rounded-xl border bg-gray-50 transition-colors ${
                  isOver ? 'border-blue-400 bg-blue-50/60' : 'border-gray-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2 border-b border-gray-200 px-3 py-2.5">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="truncate text-sm font-semibold text-gray-800">{stage.name}</span>
                    <span className="shrink-0 rounded-full bg-gray-200 px-2 py-0.5 text-xs font-medium text-gray-600">
                      {stageOpps.length}
                    </span>
                  </div>
                  <span className="shrink-0 text-xs font-medium text-gray-500">{formatValue(stageValue)}</span>
                </div>
                <div className="flex-1 space-y-2 overflow-y-auto p-2">
                  {stageOpps.map((opp) => (
                    <OpportunityCard
                      key={opp.id}
                      opportunity={opp}
                      isDragging={draggingId === opp.id}
                      menuOpen={openMenuId === opp.id}
                      onToggleMenu={() => setOpenMenuId(openMenuId === opp.id ? null : opp.id)}
                      onDragStart={(e) => {
                        e.dataTransfer.setData('text/plain', opp.id)
                        e.dataTransfer.effectAllowed = 'move'
                        setDraggingId(opp.id)
                        setOpenMenuId(null)
                      }}
                      onDragEnd={() => {
                        setDraggingId(null)
                        setDragOverStageId(null)
                      }}
                      onSetStatus={(status) => setStatus(opp.id, status)}
                      onDelete={() => deleteOpportunity(opp.id)}
                    />
                  ))}
                  {stageOpps.length === 0 && (
                    <div className="rounded-lg border border-dashed border-gray-200 p-4 text-center text-xs text-gray-400">
                      No opportunities
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {showNew && activePipeline && (
        <NewOpportunityModal
          pipeline={activePipeline}
          stages={stages}
          onClose={() => setShowNew(false)}
          onCreated={(opp) => {
            setShowNew(false)
            setOpportunities((opps) => [opp, ...opps])
            toast.success('Opportunity created')
            // Quiet refresh so the card reflects exactly what the CRM stored.
            fetchBoard(activePipelineId, true)
          }}
        />
      )}
    </div>
  )
}

// ── Card ─────────────────────────────────────────────────────────────────────

function OpportunityCard({
  opportunity: opp,
  isDragging,
  menuOpen,
  onToggleMenu,
  onDragStart,
  onDragEnd,
  onSetStatus,
  onDelete,
}: {
  opportunity: Opportunity
  isDragging: boolean
  menuOpen: boolean
  onToggleMenu: () => void
  onDragStart: (e: React.DragEvent<HTMLDivElement>) => void
  onDragEnd: () => void
  onSetStatus: (status: OppStatus) => void
  onDelete: () => void
}) {
  const style = STATUS_STYLES[opp.status] || STATUS_STYLES.open
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: isDragging ? 0.4 : 1, y: 0 }}
      transition={{ duration: 0.18 }}
    >
      <div
        draggable
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        className={`group relative cursor-grab rounded-xl border border-gray-200 border-l-4 ${style.border} bg-white p-3 shadow-sm transition-shadow hover:shadow-md active:cursor-grabbing`}
      >
        <div className="flex items-start justify-between gap-2">
          <p className="min-w-0 truncate text-sm font-medium text-gray-900">{opp.name}</p>
          <div className="relative shrink-0" onMouseDown={(e) => e.stopPropagation()}>
            <button
              onClick={onToggleMenu}
              className="rounded p-1 text-gray-400 opacity-0 transition-opacity hover:bg-gray-100 hover:text-gray-600 focus:opacity-100 group-hover:opacity-100"
              aria-label="Opportunity actions"
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>
            {menuOpen && (
              <div className="absolute right-0 top-7 z-20 w-40 overflow-hidden rounded-lg border border-gray-200 bg-white py-1 shadow-lg">
                {opp.status !== 'won' && (
                  <MenuItem icon={<Trophy className="h-3.5 w-3.5" />} label="Mark Won" onClick={() => onSetStatus('won')} />
                )}
                {opp.status !== 'lost' && (
                  <MenuItem icon={<XCircle className="h-3.5 w-3.5" />} label="Mark Lost" onClick={() => onSetStatus('lost')} />
                )}
                {opp.status !== 'open' && (
                  <MenuItem icon={<RotateCcw className="h-3.5 w-3.5" />} label="Reopen" onClick={() => onSetStatus('open')} />
                )}
                <div className="my-1 border-t border-gray-100" />
                <MenuItem
                  icon={<Trash2 className="h-3.5 w-3.5" />}
                  label="Delete"
                  destructive
                  onClick={onDelete}
                />
              </div>
            )}
          </div>
        </div>

        {opp.contact?.name && (
          <p className="mt-1 flex items-center gap-1.5 text-xs text-gray-500">
            <User className="h-3 w-3 shrink-0" />
            <span className="truncate">{opp.contact.name}</span>
          </p>
        )}

        <div className="mt-2 flex items-center justify-between gap-2">
          <span className="text-sm font-semibold text-gray-800">{formatValue(opp.monetaryValue)}</span>
          {style.label && (
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${style.badge}`}>
              {style.label}
            </span>
          )}
        </div>
      </div>
    </motion.div>
  )
}

function MenuItem({
  icon,
  label,
  onClick,
  destructive = false,
}: {
  icon: React.ReactNode
  label: string
  onClick: () => void
  destructive?: boolean
}) {
  return (
    <button
      onClick={onClick}
      className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm ${
        destructive ? 'text-red-600 hover:bg-red-50' : 'text-gray-700 hover:bg-gray-50'
      }`}
    >
      {icon}
      {label}
    </button>
  )
}

// ── New Opportunity modal ────────────────────────────────────────────────────

function NewOpportunityModal({
  pipeline,
  stages,
  onClose,
  onCreated,
}: {
  pipeline: Pipeline
  stages: Stage[]
  onClose: () => void
  onCreated: (opp: Opportunity) => void
}) {
  const [saving, setSaving] = useState(false)
  const [name, setName] = useState('')
  const [stageId, setStageId] = useState(stages[0]?.id || '')
  const [value, setValue] = useState('')

  // Contact picker
  const [contactQuery, setContactQuery] = useState('')
  const [contactResults, setContactResults] = useState<ContactResult[]>([])
  const [searching, setSearching] = useState(false)
  const [selectedContact, setSelectedContact] = useState<ContactResult | null>(null)
  const searchSeq = useRef(0)

  useEffect(() => {
    const q = contactQuery.trim()
    if (!q || selectedContact) {
      setContactResults([])
      setSearching(false)
      return
    }
    setSearching(true)
    const seq = ++searchSeq.current
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/contacts?search=${encodeURIComponent(q)}`)
        const data = await res.json()
        if (seq !== searchSeq.current) return
        if (!res.ok) throw new Error(data.error || 'Search failed')
        // Only CRM-linked contacts can be attached to a CRM opportunity.
        const linked = ((data.contacts || []) as ContactResult[]).filter((c) => c.ghl_contact_id)
        setContactResults(linked.slice(0, 8))
      } catch {
        if (seq === searchSeq.current) setContactResults([])
      } finally {
        if (seq === searchSeq.current) setSearching(false)
      }
    }, 300)
    return () => clearTimeout(t)
  }, [contactQuery, selectedContact])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) {
      toast.error('Name is required')
      return
    }
    if (!stageId) {
      toast.error('Choose a pipeline stage')
      return
    }
    if (!selectedContact?.ghl_contact_id) {
      toast.error('Pick a contact — the CRM requires one per opportunity')
      return
    }
    setSaving(true)
    try {
      const res = await fetch('/api/opportunities', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          pipelineId: pipeline.id,
          pipelineStageId: stageId,
          monetaryValue: value ? Number(value) : undefined,
          contactId: selectedContact?.ghl_contact_id || undefined,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to create opportunity')

      const created = (data.opportunity || {}) as Partial<Opportunity> & { id?: string }
      onCreated({
        id: created.id || `tmp-${Date.now()}`,
        name: created.name || name.trim(),
        monetaryValue: created.monetaryValue ?? (value ? Number(value) : 0),
        status: (created.status as OppStatus) || 'open',
        pipelineId: created.pipelineId || pipeline.id,
        pipelineStageId: created.pipelineStageId || stageId,
        contact:
          created.contact ||
          (selectedContact
            ? {
                id: selectedContact.ghl_contact_id || undefined,
                name: [selectedContact.first_name, selectedContact.last_name].filter(Boolean).join(' '),
                email: selectedContact.email || undefined,
              }
            : null),
      })
    } catch (e: unknown) {
      toast.error((e as Error).message || 'Failed to create opportunity')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.15 }}
        className="w-full max-w-lg rounded-2xl bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-gray-100 p-6">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">New Opportunity</h2>
            <p className="text-xs text-gray-500">Pipeline: {pipeline.name}</p>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          <div>
            <label className="text-sm font-medium text-gray-700">Name *</label>
            <input
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Website redesign — Acme Co."
              className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="text-sm font-medium text-gray-700">Stage *</label>
              <select
                value={stageId}
                onChange={(e) => setStageId(e.target.value)}
                className="mt-1 w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {stages.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-sm font-medium text-gray-700">Value ($)</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                placeholder="0"
                className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          <div>
            <label className="text-sm font-medium text-gray-700">Contact</label>
            {selectedContact ? (
              <div className="mt-1 flex items-center justify-between rounded-md border border-gray-300 bg-gray-50 px-3 py-2 text-sm">
                <span className="flex min-w-0 items-center gap-2 text-gray-800">
                  <User className="h-4 w-4 shrink-0 text-gray-400" />
                  <span className="truncate">
                    {[selectedContact.first_name, selectedContact.last_name].filter(Boolean).join(' ') ||
                      selectedContact.email}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedContact(null)
                    setContactQuery('')
                  }}
                  className="text-gray-400 hover:text-gray-600"
                  aria-label="Remove contact"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <div className="relative mt-1">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                <input
                  value={contactQuery}
                  onChange={(e) => setContactQuery(e.target.value)}
                  placeholder="Search contacts by name or email..."
                  className="w-full rounded-md border border-gray-300 py-2 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                {contactQuery.trim() && (
                  <div className="absolute z-10 mt-1 max-h-56 w-full overflow-y-auto rounded-lg border border-gray-200 bg-white shadow-lg">
                    {searching ? (
                      <div className="flex items-center gap-2 px-3 py-2.5 text-sm text-gray-500">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Searching...
                      </div>
                    ) : contactResults.length === 0 ? (
                      <div className="px-3 py-2.5 text-sm text-gray-500">No CRM-linked contacts found</div>
                    ) : (
                      contactResults.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setSelectedContact(c)}
                          className="flex w-full flex-col px-3 py-2 text-left hover:bg-gray-50"
                        >
                          <span className="text-sm text-gray-900">
                            {[c.first_name, c.last_name].filter(Boolean).join(' ') || c.email || 'Unnamed'}
                          </span>
                          {c.email && <span className="text-xs text-gray-500">{c.email}</span>}
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex gap-3 pt-2">
            <Button type="button" variant="outline" onClick={onClose} className="flex-1" disabled={saving}>
              Cancel
            </Button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:pointer-events-none disabled:opacity-50"
            >
              {saving ? 'Creating...' : 'Create Opportunity'}
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  )
}
