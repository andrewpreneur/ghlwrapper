'use client'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { GripVertical, Maximize, Minus, Plus, X, Zap } from 'lucide-react'
import { ACTION_META, ACTION_META_BY_TYPE, type FlowActionType, type FlowPath, type FlowStep } from '@/lib/flows/types'
import { ACTION_GROUPS, STEP_ICONS, summarize } from '@/components/flows/lib'

export interface InsertTarget { container: FlowPath; index: number }
export interface DragSource { container: FlowPath; index: number; id: string }

interface ChainCallbacks {
  selectedId: string | null
  /** non-null while a step card is being dragged */
  dragging: DragSource | null
  onSelect: (id: string) => void
  onDelete: (container: FlowPath, index: number) => void
  onAdd: (target: InsertTarget) => void
  onDragStart: (src: DragSource) => void
  onDragEnd: () => void
  onDrop: (target: InsertTarget) => void
}

// ── Pannable / zoomable viewport ─────────────────────────────
const MIN_Z = 0.4
const MAX_Z = 1.75
const clampZ = (z: number) => Math.min(MAX_Z, Math.max(MIN_Z, z))

const isInteractive = (t: EventTarget | null) =>
  t instanceof Element && !!t.closest('button, [role="button"], input, textarea, select, a')

interface ViewState { x: number; y: number; z: number }

export function CanvasViewport({ children, onBackgroundClick }: {
  children: React.ReactNode
  onBackgroundClick?: () => void
}) {
  const viewportRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const [view, setView] = useState<ViewState>({ x: 0, y: 24, z: 1 })
  const [panning, setPanning] = useState(false)
  const pan = useRef<{ id: number; startX: number; startY: number; lastX: number; lastY: number; moved: boolean } | null>(null)
  const touch = useRef<{ mode: 'pan' | 'pinch'; x: number; y: number; dist: number } | null>(null)
  const suppressClick = useRef(false)

  const zoomAt = useCallback((px: number, py: number, factor: number) => {
    setView((v) => {
      const z = clampZ(v.z * factor)
      const k = z / v.z
      return { x: px - (px - v.x) * k, y: py - (py - v.y) * k, z }
    })
  }, [])

  const zoomAtCenter = useCallback((factor: number) => {
    const el = viewportRef.current
    if (!el) return
    zoomAt(el.clientWidth / 2, el.clientHeight / 2, factor)
  }, [zoomAt])

  /** Reset pan+zoom: 100%, trigger column horizontally centered near the top. */
  const fit = useCallback(() => {
    const vp = viewportRef.current
    const c = contentRef.current
    if (!vp || !c) return
    setView({ x: Math.max(16, (vp.clientWidth - c.offsetWidth) / 2), y: 24, z: 1 })
  }, [])

  useLayoutEffect(() => { fit() }, [fit])

  // Wheel: two-finger scroll pans, ctrl/pinch zooms towards the cursor.
  // Non-passive so preventDefault stops browser page zoom / overscroll.
  useEffect(() => {
    const el = viewportRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      if (e.ctrlKey || e.metaKey) {
        const r = el.getBoundingClientRect()
        zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * 0.01))
      } else {
        setView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }))
      }
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoomAt])

  // Mouse pan: middle button anywhere, left button on empty background.
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse') return
    const middle = e.button === 1
    if (!middle && (e.button !== 0 || isInteractive(e.target))) return
    e.preventDefault()
    pan.current = { id: e.pointerId, startX: e.clientX, startY: e.clientY, lastX: e.clientX, lastY: e.clientY, moved: false }
    viewportRef.current?.setPointerCapture(e.pointerId)
    setPanning(true)
  }
  const onPointerMove = (e: React.PointerEvent) => {
    const p = pan.current
    if (!p || e.pointerId !== p.id) return
    const dx = e.clientX - p.lastX
    const dy = e.clientY - p.lastY
    p.lastX = e.clientX
    p.lastY = e.clientY
    if (Math.abs(e.clientX - p.startX) + Math.abs(e.clientY - p.startY) > 3) p.moved = true
    if (dx || dy) setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy }))
  }
  const endPan = (e: React.PointerEvent) => {
    const p = pan.current
    if (!p || e.pointerId !== p.id) return
    if (p.moved) suppressClick.current = true
    pan.current = null
    setPanning(false)
  }

  // Touch: one finger on empty canvas pans, two fingers pinch-zoom (+pan).
  const onTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      const [a, b] = [e.touches[0], e.touches[1]]
      touch.current = {
        mode: 'pinch',
        x: (a.clientX + b.clientX) / 2,
        y: (a.clientY + b.clientY) / 2,
        dist: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
      }
    } else if (e.touches.length === 1 && !isInteractive(e.target)) {
      touch.current = { mode: 'pan', x: e.touches[0].clientX, y: e.touches[0].clientY, dist: 0 }
    } else {
      touch.current = null
    }
  }
  const onTouchMove = (e: React.TouchEvent) => {
    const s = touch.current
    if (!s) return
    if (s.mode === 'pinch' && e.touches.length === 2) {
      const [a, b] = [e.touches[0], e.touches[1]]
      const cx = (a.clientX + b.clientX) / 2
      const cy = (a.clientY + b.clientY) / 2
      const dist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
      const r = viewportRef.current?.getBoundingClientRect()
      if (r && s.dist > 0) zoomAt(cx - r.left, cy - r.top, dist / s.dist)
      setView((v) => ({ ...v, x: v.x + (cx - s.x), y: v.y + (cy - s.y) }))
      s.x = cx; s.y = cy; s.dist = dist
    } else if (s.mode === 'pan' && e.touches.length === 1) {
      const t = e.touches[0]
      setView((v) => ({ ...v, x: v.x + (t.clientX - s.x), y: v.y + (t.clientY - s.y) }))
      s.x = t.clientX; s.y = t.clientY
    }
  }
  const onTouchEnd = (e: React.TouchEvent) => {
    if (e.touches.length === 1) {
      touch.current = { mode: 'pan', x: e.touches[0].clientX, y: e.touches[0].clientY, dist: 0 }
    } else if (e.touches.length === 0) {
      touch.current = null
    }
  }

  const onClick = (e: React.MouseEvent) => {
    if (suppressClick.current) { suppressClick.current = false; return }
    if (isInteractive(e.target)) return
    onBackgroundClick?.()
  }

  const ctrlBtn =
    'flex h-7 w-7 items-center justify-center rounded-full text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900'

  return (
    <div
      ref={viewportRef}
      className={`relative min-w-0 flex-1 touch-none overflow-hidden bg-[#fafafa] ${panning ? 'cursor-grabbing' : ''}`}
      style={{
        backgroundImage: 'radial-gradient(circle, #e2e2e2 1px, transparent 1px)',
        backgroundSize: `${20 * view.z}px ${20 * view.z}px`,
        backgroundPosition: `${view.x}px ${view.y}px`,
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endPan}
      onPointerCancel={endPan}
      onMouseDown={(e) => { if (e.button === 1) e.preventDefault() }}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      onClick={onClick}
    >
      <div
        ref={contentRef}
        className="absolute left-0 top-0 flex w-max flex-col items-center px-6 py-8"
        style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})`, transformOrigin: '0 0' }}
      >
        {children}
      </div>

      {/* Floating zoom controls */}
      <div className="btn-elevated absolute bottom-4 right-4 z-10 flex items-center gap-0.5 rounded-full border border-gray-200 bg-white p-1 shadow-lg">
        <button type="button" onClick={() => zoomAtCenter(1 / 1.2)} aria-label="Zoom out" className={ctrlBtn}>
          <Minus className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => zoomAtCenter(1 / view.z)}
          title="Reset to 100%"
          className="min-w-11 rounded-full px-1 py-1 text-center text-xs font-medium tabular-nums text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-900"
        >
          {Math.round(view.z * 100)}%
        </button>
        <button type="button" onClick={() => zoomAtCenter(1.2)} aria-label="Zoom in" className={ctrlBtn}>
          <Plus className="h-3.5 w-3.5" />
        </button>
        <span className="mx-0.5 h-4 w-px bg-gray-200" />
        <button type="button" onClick={fit} aria-label="Fit to view" title="Fit" className={ctrlBtn}>
          <Maximize className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  )
}

// ── Connector with "+" button (doubles as a drop target) ─────
function PlusConnector({ target, cb }: { target: InsertTarget; cb: ChainCallbacks }) {
  const [over, setOver] = useState(false)
  const dragging = !!cb.dragging
  return (
    <div
      className={`flex flex-col items-center ${dragging ? 'px-8' : ''}`}
      onDragOver={dragging ? (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setOver(true) } : undefined}
      onDragLeave={dragging ? (e) => {
        if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) setOver(false)
      } : undefined}
      onDrop={dragging ? (e) => { e.preventDefault(); setOver(false); cb.onDrop(target) } : undefined}
    >
      <div className="h-3 w-px bg-gray-300" />
      <button
        type="button"
        onClick={() => cb.onAdd(target)}
        aria-label={dragging ? 'Move step here' : 'Add step'}
        className={`flex items-center justify-center rounded-full border transition-all duration-150 ${
          dragging
            ? over
              ? 'h-8 w-8 scale-110 border-gray-900 bg-gray-900 text-white ring-2 ring-gray-900 ring-offset-2 ring-offset-[#fafafa]'
              : 'h-7 w-7 border-gray-900 bg-gray-900 text-white'
            : 'h-6 w-6 border-gray-300 bg-white text-gray-400 hover:scale-110 hover:border-gray-900 hover:bg-gray-900 hover:text-white'
        }`}
      >
        <Plus className={dragging ? 'h-4 w-4' : 'h-3.5 w-3.5'} />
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
  const beingDragged = cb.dragging?.id === step.id
  const width = narrow ? 'w-[240px] sm:w-[260px]' : 'w-[260px] sm:w-[340px]'

  return (
    <div className="flex flex-col items-center">
      <div
        role="button"
        tabIndex={0}
        draggable
        onDragStart={(e) => {
          e.stopPropagation()
          e.dataTransfer.setData('text/plain', step.id)
          e.dataTransfer.effectAllowed = 'move'
          const src: DragSource = { container, index, id: step.id }
          // Defer the state update so the browser captures the drag image
          // before the DOM re-renders (drop targets growing, opacity, …).
          setTimeout(() => cb.onDragStart(src), 0)
        }}
        onDragEnd={(e) => { e.stopPropagation(); cb.onDragEnd() }}
        onClick={(e) => { e.stopPropagation(); cb.onSelect(step.id) }}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); cb.onSelect(step.id) } }}
        className={`group relative ${width} max-w-full cursor-pointer rounded-xl border bg-white p-3.5 text-left shadow-sm transition-shadow hover:shadow-md ${
          selected ? 'border-gray-900 ring-2 ring-gray-900 ring-offset-2 ring-offset-[#fafafa]' : 'border-gray-200'
        } ${beingDragged ? 'opacity-50' : ''}`}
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
        <span
          title="Drag to move"
          className="absolute -top-2 right-5 flex h-6 w-6 cursor-grab items-center justify-center rounded-full border border-gray-200 bg-white text-gray-400 opacity-0 shadow-sm transition-opacity group-hover:opacity-100"
        >
          <GripVertical className="h-3.5 w-3.5" />
        </span>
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
    <div className="flex min-w-[260px] flex-col items-center border-t border-gray-300 px-4 sm:min-w-[300px]">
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
            <PlusConnector target={{ container, index: i }} cb={cb} />
            <StepNode step={s} container={container} index={i} narrow={narrow} cb={cb} />
          </motion.div>
        ))}
      </AnimatePresence>
      <motion.div layout className="flex flex-col items-center">
        <PlusConnector target={{ container, index: steps.length }} cb={cb} />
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
      className="w-[260px] max-w-full rounded-xl border border-dashed border-gray-400 bg-gray-900 p-3.5 text-white shadow-sm sm:w-[340px]"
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
