'use client'
import { useState } from 'react'
import Link from 'next/link'
import { Building2, Plus, Users, DollarSign, Target, Settings2, X } from 'lucide-react'
import { toast } from 'sonner'

interface ClinicRow {
  id: string
  name: string
  city: string | null
  state: string | null
  is_primary: boolean
  revenue_goal: string | number | null
  status: string | null
  contact_count: number
  total_revenue: string | number
}

function money(n: string | number | null): string {
  const v = Number(n || 0)
  return v.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })
}

export function DirectorDashboard({ clinics: initial }: { clinics: ClinicRow[] }) {
  const [clinics, setClinics] = useState(initial)
  const [showAdd, setShowAdd] = useState(false)

  const totalContacts = clinics.reduce((s, c) => s + (c.contact_count || 0), 0)
  const totalRevenue = clinics.reduce((s, c) => s + Number(c.total_revenue || 0), 0)

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Director Dashboard</h1>
          <p className="text-sm text-gray-500 mt-1">Manage all clinics across your organization.</p>
        </div>
        <button
          onClick={() => setShowAdd(true)}
          className="inline-flex items-center gap-2 rounded-lg bg-[#0D1B2A] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1a2f45] transition-colors"
        >
          <Plus className="h-4 w-4" /> Add Clinic
        </button>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <SummaryCard icon={Building2} label="Clinics" value={String(clinics.length)} />
        <SummaryCard icon={Users} label="Total Contacts" value={String(totalContacts)} />
        <SummaryCard icon={DollarSign} label="Total Revenue" value={money(totalRevenue)} />
      </div>

      {/* Single tab: Clinics */}
      <div className="border-b border-gray-200">
        <div className="flex gap-6">
          <button className="border-b-2 border-[#73BCDD] px-1 pb-2.5 text-sm font-semibold text-[#2a779b]">
            Clinics
          </button>
        </div>
      </div>

      {/* Clinics table */}
      <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
        <table className="w-full">
          <thead>
            <tr className="border-b border-gray-100 bg-gray-50 text-left">
              <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-gray-500">Clinic</th>
              <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-gray-500">Contacts</th>
              <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-gray-500">Total Revenue</th>
              <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-gray-500 hidden md:table-cell">Goal</th>
              <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wide text-gray-500">Manage</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {clinics.map((c) => (
              <tr key={c.id} className="hover:bg-gray-50/60 transition-colors">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#73BCDD]/10 text-[#2a779b] shrink-0">
                      <Building2 className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-gray-900 truncate">
                        {c.name}
                        {c.is_primary && <span className="ml-2 text-[10px] font-medium text-gray-400">PRIMARY</span>}
                      </p>
                      <p className="text-xs text-gray-400">{[c.city, c.state].filter(Boolean).join(', ') || '—'}</p>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3 text-sm text-gray-700">{c.contact_count}</td>
                <td className="px-4 py-3 text-sm font-medium text-gray-900">{money(c.total_revenue)}</td>
                <td className="px-4 py-3 text-sm text-gray-500 hidden md:table-cell">
                  {c.revenue_goal ? money(c.revenue_goal) : <span className="text-gray-300">—</span>}
                </td>
                <td className="px-4 py-3 text-right">
                  <Link
                    href={`/director/clinics/${c.id}`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 hover:border-gray-300 transition-colors"
                  >
                    <Settings2 className="h-3.5 w-3.5" /> Manage Clinic
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showAdd && (
        <AddClinicModal
          onClose={() => setShowAdd(false)}
          onCreated={(c) => { setClinics((prev) => [...prev, c]); setShowAdd(false) }}
        />
      )}
    </div>
  )
}

function SummaryCard({ icon: Icon, label, value }: { icon: typeof Building2; label: string; value: string }) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4">
      <div className="flex items-center gap-3">
        <div className="rounded-lg bg-[#73BCDD]/10 p-2 text-[#2a779b]"><Icon className="h-5 w-5" /></div>
        <div>
          <p className="text-xs text-gray-400">{label}</p>
          <p className="text-lg font-bold text-gray-900">{value}</p>
        </div>
      </div>
    </div>
  )
}

function AddClinicModal({ onClose, onCreated }: { onClose: () => void; onCreated: (c: ClinicRow) => void }) {
  const [form, setForm] = useState({
    name: '', email: '', phone: '', address_street: '', city: '', state: '', zip: '',
    director_name: '', director_email: '', revenue_goal: '',
  })
  const [saving, setSaving] = useState(false)
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }))

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!form.name.trim()) { toast.error('Clinic name is required'); return }
    setSaving(true)
    try {
      const res = await fetch('/api/clinics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, revenue_goal: form.revenue_goal ? Number(form.revenue_goal) : null }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to create clinic')
      toast.success(`Clinic "${data.clinic.name}" added`)
      onCreated({ ...data.clinic, contact_count: 0, total_revenue: 0 })
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  const field = (k: keyof typeof form, label: string, opts: { type?: string; required?: boolean } = {}) => (
    <div>
      <label className="block text-xs font-medium text-gray-600 mb-1">{label}{opts.required && <span className="text-red-500"> *</span>}</label>
      <input
        type={opts.type || 'text'} value={form[k]} onChange={set(k)}
        className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-[#73BCDD] focus:outline-none focus:ring-2 focus:ring-[#73BCDD]/20"
      />
    </div>
  )

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-gray-100 p-5">
          <h2 className="text-lg font-semibold">Add Clinic</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X className="h-5 w-5" /></button>
        </div>
        <form onSubmit={submit} className="p-5 space-y-4">
          {field('name', 'Clinic name', { required: true })}
          <div className="grid grid-cols-2 gap-3">
            {field('email', 'Clinic email', { type: 'email' })}
            {field('phone', 'Phone')}
          </div>
          {field('address_street', 'Street address')}
          <div className="grid grid-cols-3 gap-3">
            {field('city', 'City')}
            {field('state', 'State')}
            {field('zip', 'ZIP')}
          </div>
          <div className="grid grid-cols-2 gap-3">
            {field('director_name', 'Director name')}
            {field('director_email', 'Director email', { type: 'email' })}
          </div>
          {field('revenue_goal', 'Revenue goal (USD)', { type: 'number' })}
          <p className="text-xs text-gray-400">
            When a director email is provided, an invite will be sent (coming soon).
          </p>
          <div className="flex gap-3 pt-1">
            <button type="button" onClick={onClose} className="flex-1 rounded-lg border border-gray-200 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50">Cancel</button>
            <button type="submit" disabled={saving} className="flex-1 rounded-lg bg-[#0D1B2A] py-2.5 text-sm font-semibold text-white hover:bg-[#1a2f45] disabled:opacity-60">
              {saving ? 'Adding…' : 'Add Clinic'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
