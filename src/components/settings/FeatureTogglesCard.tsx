'use client'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'

// Client-side mirror of TOGGLEABLE_FEATURES in src/lib/features.ts
// (that module is server-only). Keep the two lists in sync.
export const FEATURE_TOGGLES: { key: string; label: string; desc: string }[] = [
  { key: 'conversations', label: 'Conversations', desc: 'Two-way messaging with contacts (SMS & email inbox).' },
  { key: 'opportunities', label: 'Opportunities', desc: 'Sales pipelines and opportunity tracking.' },
  { key: 'calendar',      label: 'Calendar',      desc: 'Appointment scheduling and calendar views.' },
  { key: 'payments',      label: 'Payments',      desc: 'Invoices, transactions, and payment history.' },
  { key: 'products',      label: 'Products',      desc: 'Product and price catalog management.' },
  { key: 'automation',    label: 'Automation',    desc: 'Automated workflows and campaign triggers.' },
  { key: 'reports',       label: 'Reports',       desc: 'Performance reporting and analytics.' },
]

/** Accessible monochrome toggle switch. */
export function FeatureSwitch({ on, disabled, label, onToggle }: {
  on: boolean
  disabled?: boolean
  label: string
  onToggle: () => void
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={onToggle}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-gray-900 focus-visible:ring-offset-2 disabled:opacity-50 ${on ? 'bg-gray-900' : 'bg-gray-200'}`}
    >
      <span
        className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow ring-0 transition-transform ${on ? 'translate-x-[22px]' : 'translate-x-0.5'}`}
      />
    </button>
  )
}

/** One label + description + switch row. */
export function FeatureToggleRow({ feature, on, disabled, onToggle }: {
  feature: { key: string; label: string; desc: string }
  on: boolean
  disabled?: boolean
  onToggle: () => void
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div className="min-w-0">
        <p className="text-sm font-medium text-gray-900">{feature.label}</p>
        <p className="text-xs text-gray-500">{feature.desc}</p>
      </div>
      <FeatureSwitch on={on} disabled={disabled} label={feature.label} onToggle={onToggle} />
    </div>
  )
}

export function FeatureTogglesCard() {
  const [features, setFeatures] = useState<Record<string, boolean> | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    fetch('/api/settings/features')
      .then(async (r) => {
        const d = await r.json()
        if (!r.ok) throw new Error(d.error || 'Failed to load features')
        if (!cancelled) setFeatures(d.features || {})
      })
      .catch(() => { if (!cancelled) setFailed(true) })
    return () => { cancelled = true }
  }, [])

  async function toggle(key: string) {
    if (!features) return
    const next = !(features[key] ?? true)
    const prev = features
    setFeatures({ ...features, [key]: next }) // optimistic
    try {
      const r = await fetch('/api/settings/features', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [key]: next }),
      })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || 'Update failed')
      setFeatures(d.features || { ...prev, [key]: next })
    } catch (e: unknown) {
      setFeatures(prev) // revert
      toast.error((e as Error).message)
    }
  }

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-5">
      <div className="mb-2">
        <p className="font-semibold text-gray-900">Features</p>
        <p className="text-sm text-gray-500">Turn modules on or off for this location.</p>
      </div>
      {failed ? (
        <p className="py-3 text-sm text-gray-400">Could not load features.</p>
      ) : (
        <div className="divide-y divide-gray-100">
          {FEATURE_TOGGLES.map((f) => (
            <FeatureToggleRow
              key={f.key}
              feature={f}
              on={features ? (features[f.key] ?? true) : true}
              disabled={!features}
              onToggle={() => toggle(f.key)}
            />
          ))}
        </div>
      )}
    </div>
  )
}
