'use client'
// ============================================================
// Flow builder — custom dropdowns replacing native <select>s.
// Dropdown (single), MultiDropdown (checkbox multi + chips) and
// InsertValueButton (personalization-token picker) all share the
// same fixed-position PopoverList so they escape the config
// panel's overflow clipping.
// ============================================================
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import { Braces, Check, ChevronDown, Search, X } from 'lucide-react'
import { CUSTOM_VALUE_TOKENS } from '@/lib/flows/types'

export interface DropdownOption {
  value: string
  label: string
  /** small gray mono preview under the label (used for tokens) */
  hint?: string
}

const triggerCls =
  'flex w-full items-center justify-between gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-left text-sm focus:outline-none focus:ring-2 focus:ring-gray-900 disabled:cursor-not-allowed disabled:bg-gray-50 disabled:text-gray-400'

// ── Shared popover list ──────────────────────────────────────
interface PopoverPanelProps {
  onClose: () => void
  anchorRef: React.RefObject<HTMLElement | null>
  options: DropdownOption[]
  isSelected: (value: string) => boolean
  onPick: (value: string) => void
  searchable: boolean
  minWidth?: number
  multi?: boolean
}

function PopoverList({ open, ...props }: PopoverPanelProps & { open: boolean }) {
  // Portal to <body>: a transformed ancestor (the sliding config panel)
  // would otherwise turn position:fixed into panel-relative positioning.
  if (typeof document === 'undefined') return null
  return createPortal(<AnimatePresence>{open && <PopoverPanel {...props} />}</AnimatePresence>, document.body)
}

/** Mounted only while open, so search/highlight state resets via initializers. */
function PopoverPanel({ onClose, anchorRef, options, isSelected, onPick, searchable, minWidth = 0, multi }: PopoverPanelProps) {
  const popRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(() => {
    const idx = options.findIndex((o) => isSelected(o.value))
    return idx >= 0 ? idx : 0
  })

  const filtered = query.trim()
    ? options.filter((o) => o.label.toLowerCase().includes(query.trim().toLowerCase()))
    : options

  // Position below the anchor (flip above when there's no room), fixed so
  // scrolling containers can't clip it. Applied imperatively (pre-paint via
  // layout effect) and re-applied on scroll/resize.
  const position = useCallback(() => {
    const el = popRef.current
    const a = anchorRef.current
    if (!el || !a) return
    const r = a.getBoundingClientRect()
    const width = Math.max(r.width, minWidth)
    const spaceBelow = window.innerHeight - r.bottom
    const openUp = spaceBelow < 296 && r.top > spaceBelow
    el.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - width - 8))}px`
    el.style.width = `${width}px`
    if (openUp) {
      el.style.top = 'auto'
      el.style.bottom = `${window.innerHeight - r.top + 4}px`
      el.style.transformOrigin = 'bottom left'
    } else {
      el.style.top = `${r.bottom + 4}px`
      el.style.bottom = 'auto'
      el.style.transformOrigin = 'top left'
    }
  }, [anchorRef, minWidth])

  useLayoutEffect(() => {
    position()
    window.addEventListener('resize', position)
    window.addEventListener('scroll', position, true)
    return () => {
      window.removeEventListener('resize', position)
      window.removeEventListener('scroll', position, true)
    }
  }, [position])

  // Outside click + keyboard while open.
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node
      if (popRef.current?.contains(t) || anchorRef.current?.contains(t)) return
      onClose()
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [onClose, anchorRef])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); onClose(); return }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        setActive((a) => {
          if (filtered.length === 0) return 0
          const next = e.key === 'ArrowDown' ? a + 1 : a - 1
          return Math.max(0, Math.min(filtered.length - 1, next))
        })
      }
      if (e.key === 'Enter') {
        e.preventDefault()
        const opt = filtered[active]
        if (opt) { onPick(opt.value); if (!multi) onClose() }
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [filtered, active, onPick, onClose, multi])

  // Keep the keyboard-active row in view.
  useEffect(() => {
    listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [active])

  return (
    <motion.div
      ref={popRef}
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.97 }}
      transition={{ duration: 0.12 }}
      style={{ position: 'fixed', left: -9999, top: 0 }}
      className="z-[60] overflow-hidden rounded-xl border border-gray-200 bg-white shadow-lg"
    >
      {searchable && (
        <div className="relative border-b border-gray-100 p-2">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-400" />
          <input
            autoFocus
            value={query}
            onChange={(e) => { setQuery(e.target.value); setActive(0) }}
            placeholder="Search…"
            className="w-full rounded-lg border border-gray-200 py-1.5 pl-7 pr-2 text-sm focus:outline-none focus:ring-2 focus:ring-gray-900"
          />
        </div>
      )}
      <div ref={listRef} className="max-h-64 overflow-y-auto p-1">
        {filtered.length === 0 ? (
          <p className="px-2.5 py-4 text-center text-xs text-gray-400">No matches.</p>
        ) : (
          filtered.map((o, i) => {
            const sel = isSelected(o.value)
            return (
              <button
                key={o.value}
                type="button"
                data-active={i === active || undefined}
                onMouseEnter={() => setActive(i)}
                onClick={() => { onPick(o.value); if (!multi) onClose() }}
                className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm ${
                  i === active ? 'bg-gray-100' : ''
                } ${sel ? 'font-semibold text-gray-900' : 'text-gray-700'}`}
              >
                {multi && (
                  <span
                    className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                      sel ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-300 bg-white text-transparent'
                    }`}
                  >
                    <Check className="h-3 w-3" />
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{o.label}</span>
                  {o.hint && (
                    <span className="block truncate font-mono text-[11px] font-normal text-gray-400">{o.hint}</span>
                  )}
                </span>
                {!multi && sel && <Check className="h-4 w-4 shrink-0 text-gray-900" />}
              </button>
            )
          })
        )}
  </div>
    </motion.div>
  )
}

// ── Single-select dropdown ───────────────────────────────────
export function Dropdown({ value, options, onChange, placeholder = 'Choose…', searchable, disabled }: {
  value: string
  options: DropdownOption[]
  onChange: (value: string) => void
  placeholder?: string
  searchable?: boolean
  disabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  const btnRef = useRef<HTMLButtonElement>(null)
  const current = options.find((o) => o.value === value)
  const close = useCallback(() => setOpen(false), [])
  return (
    <>
      <button
        ref={btnRef}
        type="button"
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => { if (e.key === 'ArrowDown' && !open) { e.preventDefault(); setOpen(true) } }}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={triggerCls}
      >
        <span className={`truncate ${current ? 'text-gray-900' : 'text-gray-400'}`}>
          {current?.label || placeholder}
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      <PopoverList
        open={open}
        onClose={close}
        anchorRef={btnRef}
        options={options}
        isSelected={(v) => v === value && v !== ''}
        onPick={onChange}
        searchable={searchable ?? options.length > 8}
      />
    </>
  )
}

// ── Multi-select dropdown (checkboxes + chips) ───────────────
export function MultiDropdown({ values, options, onChange, placeholder = 'Choose…', searchable }: {
  values: string[]
  options: DropdownOption[]
  onChange: (values: string[]) => void
  placeholder?: string
  searchable?: boolean
}) {
  const [open, setOpen] = useState(false)
  const btnRef = useRef<HTMLButtonElement>(null)
  const close = useCallback(() => setOpen(false), [])
  const toggle = (v: string) =>
    onChange(values.includes(v) ? values.filter((x) => x !== v) : [...values, v])
  return (
    <div>
      <button
        ref={btnRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => { if (e.key === 'ArrowDown' && !open) { e.preventDefault(); setOpen(true) } }}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={triggerCls}
      >
        <span className={`truncate ${values.length ? 'text-gray-900' : 'text-gray-400'}`}>
          {values.length ? `${values.length} selected` : placeholder}
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {values.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {values.map((v) => {
            const label = options.find((o) => o.value === v)?.label || v
            return (
              <span
                key={v}
                className="inline-flex max-w-full items-center gap-1 rounded-full bg-gray-900 py-1 pl-2.5 pr-1.5 text-xs font-medium text-white"
              >
                <span className="truncate">{label}</span>
                <button
                  type="button"
                  onClick={() => onChange(values.filter((x) => x !== v))}
                  className="rounded-full p-0.5 hover:bg-white/20"
                  aria-label={`Remove ${label}`}
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            )
          })}
        </div>
      )}

      <PopoverList
        multi
        open={open}
        onClose={close}
        anchorRef={btnRef}
        options={options}
        isSelected={(v) => values.includes(v)}
        onPick={toggle}
        searchable={searchable ?? options.length > 8}
      />
    </div>
  )
}

// ── "Insert value" personalization-token picker ──────────────
const TOKEN_OPTIONS: DropdownOption[] = CUSTOM_VALUE_TOKENS.map((t) => ({
  value: t.token,
  label: t.label,
  hint: t.token,
}))

export function InsertValueButton({ onInsert }: { onInsert: (token: string) => void }) {
  const [open, setOpen] = useState(false)
  const btnRef = useRef<HTMLButtonElement>(null)
  const close = useCallback(() => setOpen(false), [])
  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="inline-flex shrink-0 items-center gap-1 rounded-md border border-gray-200 bg-white px-1.5 py-0.5 text-xs font-medium text-gray-500 transition-colors hover:border-gray-300 hover:text-gray-900"
      >
        <Braces className="h-3 w-3" /> Insert value
      </button>
      <PopoverList
        open={open}
        onClose={close}
        anchorRef={btnRef}
        options={TOKEN_OPTIONS}
        isSelected={() => false}
        onPick={onInsert}
        searchable={false}
        minWidth={240}
      />
    </>
  )
}
