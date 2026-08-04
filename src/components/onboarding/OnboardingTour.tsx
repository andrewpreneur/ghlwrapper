'use client'
import { useEffect, useState, useCallback } from 'react'
import { VideoWalkthroughModal } from './VideoWalkthroughModal'

const LS_KEY = 'ss_onboarded_v1'

interface Step {
  el: HTMLElement
  title: string
  desc: string
}

interface Rect { top: number; left: number; width: number; height: number }

export function OnboardingTour() {
  const [active, setActive] = useState(false)
  const [steps, setSteps] = useState<Step[]>([])
  const [index, setIndex] = useState(0)
  const [rect, setRect] = useState<Rect | null>(null)
  const [showVideo, setShowVideo] = useState(false)

  // Decide whether to run: skip if this browser already finished it, else ask
  // the server whether this user has completed it from this IP.
  useEffect(() => {
    if (typeof window === 'undefined') return
    if (localStorage.getItem(LS_KEY)) return
    let cancelled = false
    ;(async () => {
      try {
        const r = await fetch('/api/onboarding/seen')
        const d = await r.json()
        if (cancelled) return
        if (d.seen) { localStorage.setItem(LS_KEY, '1'); return }
      } catch { return }
      // Collect the sidebar tab targets (role-adaptive — only what's rendered).
      const els = Array.from(document.querySelectorAll<HTMLElement>('[data-tour-step]'))
      const built: Step[] = els.map((el) => ({
        el,
        title: el.getAttribute('data-tour-title') || '',
        desc: el.getAttribute('data-tour-desc') || '',
      }))
      if (built.length === 0) return
      setSteps(built)
      setIndex(0)
      setActive(true)
    })()
    return () => { cancelled = true }
  }, [])

  const measure = useCallback((i: number, list: Step[]) => {
    const s = list[i]
    if (!s?.el) { setRect(null); return }
    s.el.scrollIntoView({ block: 'nearest' })
    const r = s.el.getBoundingClientRect()
    setRect({ top: r.top, left: r.left, width: r.width, height: r.height })
  }, [])

  useEffect(() => {
    if (!active) return
    measure(index, steps)
    const onResize = () => measure(index, steps)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [active, index, steps, measure])

  async function complete() {
    setActive(false)
    try { localStorage.setItem(LS_KEY, '1') } catch { /* ignore */ }
    fetch('/api/onboarding/seen', { method: 'POST' }).catch(() => { /* ignore */ })
  }

  function next() {
    if (index < steps.length - 1) setIndex((i) => i + 1)
    else { setActive(false); setShowVideo(true) } // finished tabs → play the walkthrough video
  }
  function back() { if (index > 0) setIndex((i) => i - 1) }

  if (showVideo) {
    return <VideoWalkthroughModal onClose={() => { setShowVideo(false); complete() }} />
  }

  if (!active || !rect) return null

  const pad = 6
  const tipTop = Math.min(Math.max(rect.top - 4, 12), (typeof window !== 'undefined' ? window.innerHeight : 800) - 220)
  const tipLeft = rect.left + rect.width + 16
  const isLast = index === steps.length - 1

  return (
    <div className="fixed inset-0 z-[110]" style={{ pointerEvents: 'none' }}>
      {/* Click blocker so the tour drives interaction */}
      <div className="absolute inset-0" style={{ pointerEvents: 'auto' }} />

      {/* Spotlight ring (box-shadow dims everything except the highlighted tab) */}
      <div
        className="absolute rounded-xl"
        style={{
          top: rect.top - pad,
          left: rect.left - pad,
          width: rect.width + pad * 2,
          height: rect.height + pad * 2,
          boxShadow: '0 0 0 9999px rgba(13,27,42,0.72)',
          border: '2px solid #3B82F6',
          pointerEvents: 'none',
          transition: 'all 0.2s ease',
        }}
      />

      {/* Tooltip card */}
      <div
        className="absolute w-72 rounded-2xl bg-white p-4 shadow-2xl"
        style={{ top: tipTop, left: tipLeft, pointerEvents: 'auto' }}
      >
        <div className="mb-1 flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-[#3B82F6]">
            Step {index + 1} of {steps.length}
          </span>
          <button onClick={complete} className="text-xs text-gray-400 hover:text-gray-600">Skip tour</button>
        </div>
        <h3 className="text-sm font-bold text-gray-900">{steps[index].title}</h3>
        <p className="mt-1 text-sm text-gray-600">{steps[index].desc}</p>
        <div className="mt-4 flex items-center justify-between">
          <button
            onClick={back}
            disabled={index === 0}
            className="text-sm font-medium text-gray-500 hover:text-gray-800 disabled:opacity-30"
          >
            Back
          </button>
          <button
            onClick={next}
            className="rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white hover:bg-[#20627f]"
          >
            {isLast ? 'Watch walkthrough →' : 'Next'}
          </button>
        </div>
      </div>
    </div>
  )
}
