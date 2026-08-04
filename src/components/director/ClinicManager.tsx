'use client'
import { useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, Users, DollarSign, Target, Mail, Save, X, Building2 } from 'lucide-react'
import { toast } from 'sonner'

interface Clinic {
  id: string
  name: string
  email: string | null
  phone: string | null
  address_street: string | null
  city: string | null
  state: string | null
  zip: string | null
  director_name: string | null
  director_email: string | null
  revenue_goal: string | number | null
  status: string | null
  is_primary: boolean
  contact_count: number
  total_revenue: string | number
}

function money(n: string | number | null): string {
  return Number(n || 0).toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })
}

export function ClinicManager({ clinic }: { clinic: Clinic }) {
  const [form, setForm] = useState({
    name: clinic.name || '',
    email: clinic.email || '',
    phone: clinic.phone || '',
    address_street: clinic.address_street || '',
    city: clinic.city || '',
    state: clinic.state || '',
    zip: clinic.zip || '',
    director_name: clinic.director_name || '',
    director_email: clinic.director_email || '',
    revenue_goal: clinic.revenue_goal != null ? String(clinic.revenue_goal) : '',
  })
  const [saving, setSaving] = useState(false)
  const [emailing, setEmailing] = useState(false)
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }))

  const revenue = Number(clinic.total_revenue || 0)
  const goal = Number(form.revenue_goal || 0)
  const pct = goal > 0 ? Math.min(100, Math.round((revenue / goal) * 100)) : 0

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    try {
      const res = await fetch(`/api/clinics/${clinic.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, revenue_goal: form.revenue_goal ? Number(form.revenue_goal) : null }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Save failed')
      toast.success('Clinic updated')
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  const field = (k: keyof typeof form, label: string, opts: { type?: string } = {}) => (
    <div>
      <label className="block text-xs font-medium text-gray-600 mb-1">{label}</label>
      <input
        type={opts.type || 'text'} value={form[k]} onChange={set(k)}
        className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-[#171717] focus:outline-none focus:ring-2 focus:ring-[#171717]/20"
      />
    </div>
  )

  return (
    <div className="p-6 max-w-4xl space-y-6">
      <Link href="/director" className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-700">
        <ArrowLeft className="h-4 w-4" /> Back to Director Dashboard
      </Link>

      <div className="flex items-center gap-4">
        <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-[#171717]/10 text-[#0a0a0a]">
          <Building2 className="h-7 w-7" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{clinic.name}{clinic.is_primary && <span className="ml-2 text-xs font-medium text-gray-400">PRIMARY</span>}</h1>
          <p className="text-sm text-gray-500">{[clinic.city, clinic.state].filter(Boolean).join(', ') || 'No location set'}</p>
        </div>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Stat icon={Users} label="Contacts" value={String(clinic.contact_count)} />
        <Stat icon={DollarSign} label="Total Revenue" value={money(clinic.total_revenue)} />
        <Stat icon={Target} label="Revenue Goal" value={goal > 0 ? money(goal) : '—'} sub={goal > 0 ? `${pct}% reached` : undefined} pct={goal > 0 ? pct : undefined} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Edit form */}
        <form onSubmit={save} className="lg:col-span-2 rounded-xl border border-gray-200 bg-white p-5 space-y-4">
          <p className="font-semibold text-gray-900">Clinic Details</p>
          {field('name', 'Clinic name')}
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
          <button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-[#0D1B2A] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#1a2f45] disabled:opacity-60">
            <Save className="h-4 w-4" /> {saving ? 'Saving…' : 'Save Changes'}
          </button>
        </form>

        {/* Side actions */}
        <div className="space-y-4">
          <div className="rounded-xl border border-gray-200 bg-white p-5">
            <p className="font-semibold text-gray-900 mb-1">Director</p>
            <p className="text-sm text-gray-500 mb-3">{form.director_name || 'No director set'}{form.director_email ? ` · ${form.director_email}` : ''}</p>
            <EmailDirectorButton clinicId={clinic.id} disabled={!form.director_email} emailing={emailing} setEmailing={setEmailing} />
          </div>
        </div>
      </div>
    </div>
  )
}

function Stat({ icon: Icon, label, value, sub, pct }: { icon: typeof Users; label: string; value: string; sub?: string; pct?: number }) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4">
      <div className="flex items-center gap-3">
        <div className="rounded-lg bg-[#171717]/10 p-2 text-[#0a0a0a]"><Icon className="h-5 w-5" /></div>
        <div className="min-w-0">
          <p className="text-xs text-gray-400">{label}</p>
          <p className="text-lg font-bold text-gray-900">{value}</p>
        </div>
      </div>
      {pct != null && (
        <div className="mt-3">
          <div className="h-1.5 w-full rounded-full bg-gray-100">
            <div className="h-1.5 rounded-full bg-[#171717]" style={{ width: `${pct}%` }} />
          </div>
          {sub && <p className="mt-1 text-[11px] text-gray-400">{sub}</p>}
        </div>
      )}
    </div>
  )
}

function EmailDirectorButton({ clinicId, disabled, emailing, setEmailing }: { clinicId: string; disabled: boolean; emailing: boolean; setEmailing: (v: boolean) => void }) {
  const [open, setOpen] = useState(false)
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')

  async function send() {
    if (!message.trim()) { toast.error('Message is required'); return }
    setEmailing(true)
    try {
      const res = await fetch(`/api/clinics/${clinicId}/email-director`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subject, message }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Send failed')
      toast.success(data.note || 'Email queued to director')
      setOpen(false); setSubject(''); setMessage('')
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setEmailing(false)
    }
  }

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        disabled={disabled}
        className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-gray-200 px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
        title={disabled ? 'Add a manager email first' : 'Email the location manager'}
      >
        <Mail className="h-4 w-4" /> Email Clinic Director
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-gray-100 p-5">
              <h2 className="text-lg font-semibold">Email Director</h2>
              <button onClick={() => setOpen(false)} className="text-gray-400 hover:text-gray-600"><X className="h-5 w-5" /></button>
            </div>
            <div className="p-5 space-y-3">
              <input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Subject"
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-[#171717] focus:outline-none focus:ring-2 focus:ring-[#171717]/20" />
              <textarea value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Message…" rows={5}
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-[#171717] focus:outline-none focus:ring-2 focus:ring-[#171717]/20" />
              <div className="flex gap-3">
                <button onClick={() => setOpen(false)} className="flex-1 rounded-lg border border-gray-200 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50">Cancel</button>
                <button onClick={send} disabled={emailing} className="flex-1 rounded-lg bg-[#0D1B2A] py-2.5 text-sm font-semibold text-white hover:bg-[#1a2f45] disabled:opacity-60">
                  {emailing ? 'Sending…' : 'Send'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
