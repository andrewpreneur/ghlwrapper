'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { AnimatePresence } from 'motion/react'
import { toast } from 'sonner'
import {
  ArrowLeft, Check, History, Loader2, Play,
} from 'lucide-react'
import type { FlowDefinition, FlowPath, FlowRow } from '@/lib/flows/types'
import { findStep, insertStep, makeStep, removeStep, updateStepConfig } from '@/components/flows/lib'
import { ActionPicker, EndDot, StepChain, TriggerNode, type InsertTarget } from '@/components/flows/FlowCanvas'
import { ConfigPanel, type CrmWorkflowOption, type Pipeline } from '@/components/flows/ConfigPanel'
import { RunModal } from '@/components/flows/RunModal'
import { RunsPanel } from '@/components/flows/RunsPanel'

type SaveState = 'saved' | 'saving' | 'error'

export function FlowBuilder({ flowId }: { flowId: string }) {
  const [flow, setFlow] = useState<FlowRow | null>(null)
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [definition, setDefinition] = useState<FlowDefinition | null>(null)
  const [saveState, setSaveState] = useState<SaveState>('saved')

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [pickerTarget, setPickerTarget] = useState<InsertTarget | null>(null)
  const [runModalOpen, setRunModalOpen] = useState(false)
  const [runsOpen, setRunsOpen] = useState(false)

  // Name editing
  const [editingName, setEditingName] = useState(false)
  const [nameDraft, setNameDraft] = useState('')

  // Config-panel option data, loaded once on demand.
  const [pipelines, setPipelines] = useState<Pipeline[] | null>(null)
  const [crmWorkflows, setCrmWorkflows] = useState<CrmWorkflowOption[] | null>(null)
  const pipelinesRequested = useRef(false)
  const workflowsRequested = useRef(false)

  const dirtyRef = useRef(false)
  const saveSeq = useRef(0)

  // ── Load flow ───────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const r = await fetch(`/api/flows/${flowId}`)
        const d = await r.json()
        if (cancelled) return
        if (!r.ok) {
          if (r.status === 404) { setNotFound(true); return }
          throw new Error(d.error || 'Could not load the flow')
        }
        const f = d.flow as FlowRow
        setFlow(f)
        setDefinition(f.definition?.steps ? f.definition : { trigger: 'manual', steps: [] })
      } catch (e: unknown) {
        if (!cancelled) toast.error((e as Error).message)
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => { cancelled = true }
  }, [flowId])

  // ── Autosave (debounced 800ms) ──────────────────────────────
  useEffect(() => {
    if (!dirtyRef.current || !definition) return
    const t = setTimeout(async () => {
      const mySeq = ++saveSeq.current
      try {
        const r = await fetch(`/api/flows/${flowId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ definition }),
        })
        const d = await r.json()
        if (!r.ok) throw new Error(d.error || 'Save failed')
        if (saveSeq.current === mySeq) setSaveState('saved')
      } catch (e: unknown) {
        if (saveSeq.current === mySeq) {
          setSaveState('error')
          toast.error((e as Error).message)
        }
      }
    }, 800)
    return () => clearTimeout(t)
  }, [definition, flowId])

  // IMPORTANT: all tree edits are FUNCTIONAL updates against the latest state.
  // Handlers can fire from stale closures (e.g. an exit-animating config panel)
  // — deriving from a captured `definition` would silently revert newer edits.
  const applyDefinition = useCallback((updater: (prev: FlowDefinition) => FlowDefinition) => {
    dirtyRef.current = true
    setSaveState('saving')
    setDefinition((prev) => (prev ? updater(prev) : prev))
  }, [])

  // ── Tree edits ──────────────────────────────────────────────
  const handleAdd = useCallback((target: InsertTarget) => setPickerTarget(target), [])

  const handlePick = useCallback((type: Parameters<typeof makeStep>[0]) => {
    if (!pickerTarget) return
    const step = makeStep(type)
    const target = pickerTarget
    applyDefinition((prev) => insertStep(prev, target.container, target.index, step))
    setPickerTarget(null)
    setSelectedId(step.id)
  }, [pickerTarget, applyDefinition])

  const handleDelete = useCallback((container: FlowPath, index: number) => {
    applyDefinition((prev) => {
      const next = removeStep(prev, container, index)
      // Clear the selection if the selected step no longer exists.
      setSelectedId((sel) => (sel && !findStep(next, sel) ? null : sel))
      return next
    })
  }, [applyDefinition])

  const handleConfigChange = useCallback((patch: Record<string, unknown>) => {
    if (!selectedId) return
    const id = selectedId
    applyDefinition((prev) => updateStepConfig(prev, id, patch))
  }, [selectedId, applyDefinition])

  // ── Flow meta edits ─────────────────────────────────────────
  async function patchFlow(body: Record<string, unknown>) {
    const r = await fetch(`/api/flows/${flowId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const d = await r.json()
    if (!r.ok) throw new Error(d.error || 'Update failed')
    return d.flow as FlowRow
  }

  async function commitName() {
    setEditingName(false)
    const name = nameDraft.trim()
    if (!flow || !name || name === flow.name) return
    setFlow({ ...flow, name })
    try {
      await patchFlow({ name })
    } catch (e: unknown) {
      toast.error((e as Error).message)
    }
  }

  async function toggleStatus() {
    if (!flow) return
    const status = flow.status === 'active' ? 'draft' : 'active'
    const prev = flow
    setFlow({ ...flow, status })
    try {
      await patchFlow({ status })
    } catch (e: unknown) {
      setFlow(prev)
      toast.error((e as Error).message)
    }
  }

  // ── Option data for the config panel ────────────────────────
  const ensurePipelines = useCallback(() => {
    if (pipelinesRequested.current) return
    pipelinesRequested.current = true
    fetch('/api/opportunities')
      .then((r) => r.json())
      .then((d) => setPipelines((d.pipelines || []) as Pipeline[]))
      .catch(() => { pipelinesRequested.current = false })
  }, [])

  const ensureWorkflows = useCallback(() => {
    if (workflowsRequested.current) return
    workflowsRequested.current = true
    fetch('/api/automation/workflows')
      .then((r) => r.json())
      .then((d) => setCrmWorkflows((d.workflows || []) as CrmWorkflowOption[]))
      .catch(() => { workflowsRequested.current = false })
  }, [])

  // ── Render ──────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="flex h-full items-center justify-center gap-2 text-sm text-gray-400">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading flow…
      </div>
    )
  }

  if (notFound || !flow || !definition) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3">
        <p className="text-sm text-gray-500">This flow doesn&apos;t exist or was deleted.</p>
        <Link
          href="/automation"
          className="inline-flex items-center gap-1.5 rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-black"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Automation
        </Link>
      </div>
    )
  }

  const selectedStep = selectedId ? findStep(definition, selectedId) : null
  const canRun = definition.steps.length > 0
  const active = flow.status === 'active'

  return (
    <div className="flex h-full flex-col">
      {/* ── Top bar ── */}
      <header className="flex items-center gap-3 border-b border-gray-200 bg-white px-4 py-3">
        <Link
          href="/automation"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-900"
          aria-label="Back to Automation"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>

        {editingName ? (
          <input
            autoFocus
            value={nameDraft}
            onChange={(e) => setNameDraft(e.target.value)}
            onBlur={commitName}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitName()
              if (e.key === 'Escape') setEditingName(false)
            }}
            className="min-w-0 flex-1 rounded-lg border border-gray-300 px-2.5 py-1 text-sm font-semibold text-gray-900 focus:outline-none focus:ring-2 focus:ring-gray-900 sm:max-w-xs"
          />
        ) : (
          <button
            onClick={() => { setNameDraft(flow.name); setEditingName(true) }}
            title="Rename flow"
            className="min-w-0 truncate rounded-lg px-2.5 py-1 text-left text-sm font-semibold text-gray-900 hover:bg-gray-100"
          >
            {flow.name}
          </button>
        )}

        <button
          onClick={toggleStatus}
          title={active ? 'Deactivate this flow' : 'Activate this flow'}
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
            active
              ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
              : 'border-gray-200 bg-gray-50 text-gray-600 hover:bg-gray-100'
          }`}
        >
          <span className={`h-1.5 w-1.5 rounded-full ${active ? 'bg-emerald-500' : 'bg-gray-400'}`} />
          {active ? 'Active' : 'Draft'}
        </button>

        <div className="ml-auto flex shrink-0 items-center gap-2">
          {/* Autosave indicator */}
          <span className="hidden items-center gap-1 text-xs text-gray-400 sm:inline-flex">
            {saveState === 'saving' ? (
              <><Loader2 className="h-3 w-3 animate-spin" /> Saving…</>
            ) : saveState === 'error' ? (
              <span className="text-red-500">Not saved</span>
            ) : (
              <><Check className="h-3 w-3" /> Saved</>
            )}
          </span>

          <button
            onClick={() => setRunsOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            <History className="h-4 w-4" /> Runs
          </button>

          <span title={canRun ? undefined : 'Add at least one step to run this flow'}>
            <button
              onClick={() => setRunModalOpen(true)}
              disabled={!canRun}
              className="btn-elevated inline-flex items-center gap-1.5 rounded-lg bg-gray-900 px-3.5 py-1.5 text-sm font-medium text-white hover:bg-black disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Play className="h-4 w-4" /> Run
            </button>
          </span>
        </div>
      </header>

      {/* ── Canvas + config panel ── */}
      <div className="relative flex min-h-0 flex-1">
        <div
          className="min-w-0 flex-1 overflow-auto bg-[#fafafa]"
          style={{
            backgroundImage: 'radial-gradient(circle, #e2e2e2 1px, transparent 1px)',
            backgroundSize: '20px 20px',
          }}
          onClick={() => setSelectedId(null)}
        >
          <div className="mx-auto flex w-max min-w-full flex-col items-center px-6 py-10">
            <TriggerNode />
            <StepChain
              steps={definition.steps}
              container={[]}
              cb={{ selectedId, onSelect: setSelectedId, onDelete: handleDelete, onAdd: handleAdd }}
            />
            <EndDot />
          </div>
        </div>

        <AnimatePresence>
          {selectedStep && (
            <ConfigPanel
              key={selectedStep.id}
              step={selectedStep}
              onChange={handleConfigChange}
              onClose={() => setSelectedId(null)}
              pipelines={pipelines}
              onNeedPipelines={ensurePipelines}
              crmWorkflows={crmWorkflows}
              onNeedWorkflows={ensureWorkflows}
            />
          )}
        </AnimatePresence>
      </div>

      {/* ── Overlays ── */}
      <AnimatePresence>
        {pickerTarget && (
          <ActionPicker onPick={handlePick} onClose={() => setPickerTarget(null)} />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {runModalOpen && (
          <RunModal
            flowId={flowId}
            onClose={() => setRunModalOpen(false)}
            onStarted={() => { setRunModalOpen(false); setRunsOpen(true) }}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {runsOpen && <RunsPanel flowId={flowId} onClose={() => setRunsOpen(false)} />}
      </AnimatePresence>
    </div>
  )
}
