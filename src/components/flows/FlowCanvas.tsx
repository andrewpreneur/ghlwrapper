'use client'
import { motion, AnimatePresence } from 'motion/react'
import { Plus, X, Zap } from 'lucide-react'
import { ACTION_META, ACTION_META_BY_TYPE, type FlowActionType, type FlowPath, type FlowStep } from '@/lib/flows/types'
import { ACTION_GROUPS, STEP_ICONS, summarize } from '@/components/flows/lib'

export interface InsertTarget { container: FlowPath; index: number }

interface ChainCallbacks {
  selectedId: string | null
  onSelect: (id: string) => void
  onDelete: (container: FlowPath, index: number) => void
  onAdd: (target: InsertTarget) => void
}

// ── Connector with "+" button ────────────────────────────────
function PlusConnector({ onClick }: { onClick: () => void }) {
  return (
    <div className="flex flex-col items-center">
      <div className="h-3 w-px bg-gray-300" />
      <button
        type="button"
        onClick={onClick}
        aria-label="Add step"
        className="group/plus flex h-6 w-6 items-center justify-center rounded-full border border-gray-300 bg-white text-gray-400 transition-all duration-150 hover:scale-110 hover:border-gray-900 hover:bg-gray-900 hover:text-white"
      >
        <Plus className="h-3.5 w-3.5" />
      </button>
      <div className="h-3 w-px bg-gray-300" />
    </div>
  )
}

// ── One step node card (recurses into condition branches) ────
function StepNode({ step, container, index, narrow, cb }: {
  step: FlowStep
  container: FlowPath
  index: number
  narrow?: boolean
  cb: ChainCallbacks
}) {
  const meta = ACTION_META_BY_TYPE[step.type]
  const Icon = STEP_ICONS[step.type]
  const selected = cb.selectedId === step.id
  const width = narrow ? 'w-[260px]' : 'w-[340px]'

  return (
    <div className="flex flex-col items-center">
      <div
        role="button"
        tabIndex={0}
        onClick={(e) => { e.stopPropagation(); cb.onSelect(step.id) }}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); cb.onSelect(step.id) } }}
        className={`group relative ${width} max-w-full cursor-pointer rounded-xl border bg-white p-3.5 text-left shadow-sm transition-shadow hover:shadow-md ${
          selected ? 'border-gray-900 ring-2 ring-gray-900 ring-offset-2 ring-offset-[#fafafa]' : 'border-gray-200'
        }`}
      >
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gray-100 text-gray-700">
            <Icon className="h-4.5 w-4.5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium text-gray-900">{meta?.label || step.type}</span>
            <span className="mt-0.5 block truncate text-xs text-gray-500">{summarize(step)}</span>
          </span>
        </div>
        <button
          type="button"
          aria-label="Delete step"
          onClick={(e) => { e.stopPropagation(); cb.onDelete(container, index) }}
          className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-400 opacity-0 shadow-sm transition-opacity hover:border-red-200 hover:bg-red-50 hover:text-red-600 group-hover:opacity-100"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Condition branches: two side-by-side mini-chains, then the chain rejoins below. */}
      {step.type === 'condition' && (
        <div className="flex flex-col items-center">
          <div className="h-3 w-px bg-gray-300" />
          <div className="flex items-stretch">
            <BranchColumn label="Yes" branchKey="then" step={step} container={container} index={index} cb={cb} />
            <BranchColumn label="No" branchKey="else" step={step} container={container} index={index} cb={cb} />
          </div>
          <div className="h-3 w-px bg-gray-300" />
        </div>
      )}
    </div>
  )
}

function BranchColumn({ label, branchKey, step, container, index, cb }: {
  label: string
  branchKey: 'then' | 'else'
  step: FlowStep
  container: FlowPath
  index: number
  cb: ChainCallbacks
}) {
  const steps = step[branchKey] || []
  const branchContainer: FlowPath = [...container, index, branchKey]
  const pill = branchKey === 'then'
    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
    : 'bg-gray-100 text-gray-600 border-gray-200'
  return (
    <div className="flex min-w-[300px] flex-col items-center border-t border-gray-300 px-4">
      <span className={`-mt-2.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${pill}`}>
        {label}
      </span>
      <StepChain steps={steps} container={branchContainer} narrow cb={cb} />
    </div>
  )
}

// ── A vertical chain of steps (recursive) ────────────────────
export function StepChain({ steps, container, narrow, cb }: {
  steps: FlowStep[]
  container: FlowPath
  narrow?: boolean
  cb: ChainCallbacks
}) {
  return (
    <div className="flex flex-col items-center">
      <AnimatePresence initial={false}>
        {steps.map((s, i) => (
          <motion.div
            layout
            key={s.id}
            initial={{ opacity: 0, y: 10, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            transition={{ duration: 0.18 }}
            className="flex flex-col items-center"
          >
            <PlusConnector onClick={() => cb.onAdd({ container, index: i })} />
            <StepNode step={s} container={container} index={i} narrow={narrow} cb={cb} />
          </motion.div>
        ))}
      </AnimatePresence>
      <motion.div layout className="flex flex-col items-center">
        <PlusConnector onClick={() => cb.onAdd({ container, index: steps.length })} />
      </motion.div>
    </div>
  )
}

// ── Trigger node ─────────────────────────────────────────────
export function TriggerNode() {
  return (
    <motion.div
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      className="w-[340px] max-w-full rounded-xl border border-dashed border-gray-400 bg-gray-900 p-3.5 text-white shadow-sm"
    >
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/10">
          <Zap className="h-4.5 w-4.5 text-white" />
        </span>
        <span className="min-w-0">
          <span className="block text-sm font-medium">Manual Trigger</span>
          <span className="mt-0.5 block text-xs text-gray-400">Runs when you pick contacts</span>
        </span>
      </div>
    </motion.div>
  )
}

export function EndDot() {
  return (
    <div className="flex flex-col items-center pb-2">
      <span className="h-2.5 w-2.5 rounded-full bg-gray-300 ring-4 ring-gray-200/60" />
      <span className="mt-1.5 text-[11px] font-medium uppercase tracking-wide text-gray-400">End</span>
    </div>
  )
}

// ── Action picker modal ──────────────────────────────────────
export function ActionPicker({ onPick, onClose }: {
  onPick: (type: FlowActionType) => void
  onClose: () => void
}) {
  return (
    <motion.div
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 8 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.96, y: 8 }}
        transition={{ duration: 0.15 }}
        className="flex max-h-[80vh] w-full max-w-md flex-col rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-gray-100 p-5">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">Add a step</h2>
            <p className="text-xs text-gray-500">Choose what happens next in this flow.</p>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="overflow-y-auto p-3">
          {ACTION_GROUPS.map((group) => (
            <div key={group.label} className="mb-1">
              <p className="px-2 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-gray-400">{group.label}</p>
              <div className="space-y-0.5">
                {group.types.map((type) => {
                  const meta = ACTION_META.find((a) => a.type === type)
                  if (!meta) return null
                  const Icon = STEP_ICONS[type]
                  return (
                    <button
                      key={type}
                      onClick={() => onPick(type)}
                      className="flex w-full items-start gap-3 rounded-lg px-2 py-2 text-left hover:bg-gray-50"
                    >
                      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gray-100 text-gray-700">
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-medium text-gray-800">{meta.label}</span>
                        <span className="block text-xs text-gray-500">{meta.desc}</span>
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      </motion.div>
    </motion.div>
  )
}
