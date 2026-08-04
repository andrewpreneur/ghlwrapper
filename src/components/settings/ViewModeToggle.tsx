'use client'
import { useState } from 'react'
import { Building2, Network } from 'lucide-react'
import { toast } from 'sonner'

export function ViewModeToggle({ initialMode }: { initialMode: 'clinic' | 'director' }) {
  const [mode, setMode] = useState(initialMode)
  const [saving, setSaving] = useState(false)

  async function setView(next: 'clinic' | 'director') {
    if (next === mode || saving) return
    setSaving(true)
    try {
      const res = await fetch('/api/settings/view-mode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: next }),
      })
      if (!res.ok) throw new Error('failed')
      setMode(next)
      toast.success(next === 'director' ? 'Agency View enabled' : 'Location View enabled')
      // Reload so the sidebar reflects the new mode (clinic name vs switcher).
      window.location.href = '/dashboard'
    } catch {
      toast.error('Could not change view')
      setSaving(false)
    }
  }

  const options = [
    { key: 'clinic' as const, icon: Building2, title: 'Location View', desc: 'Single location. Standard day-to-day workspace.' },
    { key: 'director' as const, icon: Network, title: 'Agency View', desc: 'Switch between locations and view each location’s data.' },
  ]

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-5">
      <div className="mb-3">
        <p className="font-semibold text-gray-900">Workspace View</p>
        <p className="text-sm text-gray-500">Choose how you navigate locations. Agency View is available to admins.</p>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {options.map((o) => {
          const active = mode === o.key
          return (
            <button
              key={o.key}
              onClick={() => setView(o.key)}
              disabled={saving}
              className={`flex items-start gap-3 rounded-xl border p-4 text-left transition-all disabled:opacity-60 ${
                active ? 'border-[#171717] bg-[#171717]/5 ring-2 ring-[#171717]/20' : 'border-gray-200 hover:border-gray-300'
              }`}
            >
              <div className={`rounded-lg p-2 ${active ? 'bg-[#171717] text-white' : 'bg-gray-100 text-gray-500'}`}>
                <o.icon className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="font-semibold text-gray-900 flex items-center gap-2">
                  {o.title}
                  {active && <span className="text-[10px] font-bold uppercase tracking-wide text-[#0a0a0a]">Active</span>}
                </p>
                <p className="text-xs text-gray-500 mt-0.5">{o.desc}</p>
              </div>
            </button>
          )
        })}
      </div>
    </div>
  )
}
