'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Building2, Plus, X, Settings2, UserPlus, Pencil, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { FEATURE_TOGGLES, FeatureToggleRow } from '@/components/settings/FeatureTogglesCard'

interface Location {
  id: string
  name: string
  city: string | null
  state: string | null
  is_primary: boolean
  email: string | null
  phone: string | null
  address_street: string | null
  zip: string | null
  contact_count: number
  staff_count: number
  crm_connected: boolean
}

function ConnDot({ on, label }: { on: boolean; label: string }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${on ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${on ? 'bg-green-500' : 'bg-gray-400'}`} /> {label}
    </span>
  )
}

export function LocationsAdminClient({ locations: initial, canCreate }: { locations: Location[]; canCreate: boolean }) {
  const [locations, setLocations] = useState(initial)
  const [manage, setManage] = useState<Location | null>(null)
  const [inviteFor, setInviteFor] = useState<Location | null>(null)
  const [featuresFor, setFeaturesFor] = useState<Location | null>(null)
  const [showNew, setShowNew] = useState(false)
  const [confirmDel, setConfirmDel] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function del(loc: Location) {
    setBusy(true)
    try {
      const r = await fetch(`/api/clinics/${loc.id}`, { method: 'DELETE' })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || 'Delete failed')
      setLocations((ls) => ls.filter((l) => l.id !== loc.id))
      setManage(null); setConfirmDel(null)
      toast.success('Location removed')
    } catch (e: unknown) { toast.error((e as Error).message) } finally { setBusy(false) }
  }

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2"><Building2 className="h-6 w-6 text-[#0a0a0a]" /> Locations</h1>
          <p className="text-sm text-gray-500 mt-0.5">All locations you manage, with CRM connection status.</p>
        </div>
        {canCreate && <Button size="sm" onClick={() => setShowNew(true)}><Plus className="h-4 w-4" /> New Location</Button>}
      </div>

      <div className="bg-white rounded-xl border border-gray-200 overflow-x-auto">
        <table className="w-full min-w-[720px]">
          <thead>
            <tr className="bg-gray-50 border-b border-gray-100 text-left text-xs uppercase text-gray-500">
              <th className="px-4 py-3">Location</th>
              <th className="px-4 py-3">Contacts</th>
              <th className="px-4 py-3">Staff</th>
              <th className="px-4 py-3">CRM</th>
              <th className="px-4 py-3 text-right">Manage</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {locations.map((l) => (
              <tr key={l.id} className="hover:bg-gray-50">
                <td className="px-4 py-3">
                  <p className="text-sm font-medium text-gray-900">{l.name}{l.is_primary && <span className="ml-1.5 text-[10px] text-gray-400">· primary</span>}</p>
                  <p className="text-xs text-gray-400">{[l.city, l.state].filter(Boolean).join(', ') || '—'}</p>
                </td>
                <td className="px-4 py-3 text-sm text-gray-700">{l.contact_count}</td>
                <td className="px-4 py-3 text-sm text-gray-700">{l.staff_count}</td>
                <td className="px-4 py-3"><ConnDot on={l.crm_connected} label={l.crm_connected ? 'Connected' : 'Not connected'} /></td>
                <td className="px-4 py-3 text-right">
                  <div className="inline-flex items-center gap-2">
                    <Button size="sm" variant="outline" onClick={() => setFeaturesFor(l)} title="Features"><Settings2 className="h-3.5 w-3.5" /> Features</Button>
                    <Button size="sm" variant="outline" onClick={() => setManage(l)}><Pencil className="h-3.5 w-3.5" /> Manage</Button>
                  </div>
                </td>
              </tr>
            ))}
            {locations.length === 0 && (
              <tr><td colSpan={6} className="px-4 py-10 text-center text-sm text-gray-400">No locations.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Manage quick actions */}
      {manage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => { setManage(null); setConfirmDel(null) }}>
          <div className="w-full max-w-sm rounded-2xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-gray-100 p-5">
              <div>
                <h2 className="text-lg font-semibold">{manage.name}</h2>
                <p className="text-xs text-gray-400">{[manage.city, manage.state].filter(Boolean).join(', ') || 'Location'}</p>
              </div>
              <button onClick={() => setManage(null)} className="text-gray-400 hover:text-gray-600"><X className="h-5 w-5" /></button>
            </div>
            <div className="p-4 space-y-2">
              <div className="flex gap-2 pb-1">
                <ConnDot on={manage.crm_connected} label={`CRM ${manage.crm_connected ? 'connected' : 'off'}`} />
              </div>
              <button onClick={() => { setInviteFor(manage); setManage(null) }} className="flex w-full items-center gap-3 rounded-lg border border-gray-200 px-3 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50">
                <UserPlus className="h-4 w-4 text-[#0a0a0a]" /> Invite user
              </button>
              <Link href={`/director/clinics/${manage.id}`} className="flex w-full items-center gap-3 rounded-lg border border-gray-200 px-3 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50">
                <Pencil className="h-4 w-4 text-gray-500" /> Edit name, address &amp; staff
              </Link>
              {!manage.is_primary && (
                confirmDel === manage.id ? (
                  <button onClick={() => del(manage)} disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-lg bg-red-600 px-3 py-2.5 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50">
                    {busy ? 'Deleting…' : 'Confirm delete location'}
                  </button>
                ) : (
                  <button onClick={() => setConfirmDel(manage.id)} className="flex w-full items-center gap-3 rounded-lg border border-red-200 px-3 py-2.5 text-sm font-medium text-red-600 hover:bg-red-50">
                    <Trash2 className="h-4 w-4" /> Delete location
                  </button>
                )
              )}
            </div>
          </div>
        </div>
      )}

      {featuresFor && <FeaturesModal location={featuresFor} onClose={() => setFeaturesFor(null)} />}
      {inviteFor && <InviteUserModal location={inviteFor} onClose={() => setInviteFor(null)} />}
      {showNew && <NewLocationModal onClose={() => setShowNew(false)} onCreated={(loc) => { setLocations((ls) => [...ls, loc]); setShowNew(false) }} />}
    </div>
  )
}

function FeaturesModal({ location, onClose }: { location: Location; onClose: () => void }) {
  const [features, setFeatures] = useState<Record<string, boolean> | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    fetch(`/api/clinics/${location.id}/features`)
      .then(async (r) => {
        const d = await r.json()
        if (!r.ok) throw new Error(d.error || 'Failed to load features')
        if (!cancelled) setFeatures(d.features || {})
      })
      .catch(() => { if (!cancelled) setFailed(true) })
    return () => { cancelled = true }
  }, [location.id])

  async function toggle(key: string) {
    if (!features) return
    const next = !(features[key] ?? true)
    const prev = features
    setFeatures({ ...features, [key]: next }) // optimistic
    try {
      const r = await fetch(`/api/clinics/${location.id}/features`, {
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
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div className="w-full max-w-md rounded-2xl bg-white shadow-2xl flex flex-col max-h-[90vh]" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-gray-100 p-5 shrink-0">
          <div><h2 className="text-lg font-semibold">Features</h2><p className="text-xs text-gray-400">{location.name}</p></div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X className="h-5 w-5" /></button>
        </div>
        <div className="p-5 overflow-y-auto">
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
      </div>
    </div>
  )
}

function InviteUserModal({ location, onClose }: { location: Location; onClose: () => void }) {
  const [form, setForm] = useState({ email: '', full_name: '', role: 'Staff' })
  const [saving, setSaving] = useState(false)
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    try {
      const res = await fetch('/api/users/invite', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, clinic_id: location.id }),
      })
      const d = await res.json()
      if (!res.ok) throw new Error(d.error || 'Invite failed')
      toast.success(`Invited ${form.email || 'user'} to ${location.name}`)
      onClose()
    } catch (e: unknown) { toast.error((e as Error).message) } finally { setSaving(false) }
  }
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div className="w-full max-w-md rounded-2xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-gray-100 p-5">
          <div><h2 className="text-lg font-semibold">Invite user</h2><p className="text-xs text-gray-400">to {location.name}</p></div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X className="h-5 w-5" /></button>
        </div>
        <form onSubmit={submit} className="p-5 space-y-3">
          <div><label className="block text-xs font-medium text-gray-500 mb-1">Email</label><input type="email" required value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-gray-900" /></div>
          <div><label className="block text-xs font-medium text-gray-500 mb-1">Full name</label><input value={form.full_name} onChange={(e) => setForm((f) => ({ ...f, full_name: e.target.value }))} className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-gray-900" /></div>
          <div><label className="block text-xs font-medium text-gray-500 mb-1">Role</label>
            <select value={form.role} onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))} className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-gray-900">
              {['Admin', 'Provider', 'Staff'].map((r) => <option key={r}>{r}</option>)}
            </select>
          </div>
          <div className="flex gap-3 pt-1">
            <Button type="button" variant="outline" onClick={onClose} className="flex-1">Cancel</Button>
            <Button type="submit" disabled={saving} className="flex-1">{saving ? 'Inviting…' : 'Invite'}</Button>
          </div>
        </form>
      </div>
    </div>
  )
}

function NewLocationModal({ onClose, onCreated }: { onClose: () => void; onCreated: (l: Location) => void }) {
  const [form, setForm] = useState({ name: '', address_street: '', city: '', state: '', zip: '', email: '', phone: '' })
  const [saving, setSaving] = useState(false)
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    try {
      const res = await fetch('/api/clinics', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) })
      const d = await res.json()
      if (!res.ok) throw new Error(d.error || 'Create failed')
      const c = d.clinic || d
      onCreated({ ...c, contact_count: 0, staff_count: 0, crm_connected: false })
      toast.success('Location created')
    } catch (e: unknown) { toast.error((e as Error).message) } finally { setSaving(false) }
  }
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div className="w-full max-w-md rounded-2xl bg-white shadow-2xl flex flex-col max-h-[90vh]" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-gray-100 p-5 shrink-0">
          <h2 className="text-lg font-semibold">New Location</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X className="h-5 w-5" /></button>
        </div>
        <form onSubmit={submit} className="p-5 space-y-3 overflow-y-auto">
          <div><label className="block text-xs font-medium text-gray-500 mb-1">Name <span className="text-red-500">*</span></label><input required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-gray-900" /></div>
          <div><label className="block text-xs font-medium text-gray-500 mb-1">Street</label><input value={form.address_street} onChange={(e) => setForm((f) => ({ ...f, address_street: e.target.value }))} className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-gray-900" /></div>
          <div className="grid grid-cols-3 gap-2">
            <div><label className="block text-xs font-medium text-gray-500 mb-1">City</label><input value={form.city} onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))} className="w-full rounded-md border border-gray-300 px-2 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-gray-900" /></div>
            <div><label className="block text-xs font-medium text-gray-500 mb-1">State</label><input value={form.state} onChange={(e) => setForm((f) => ({ ...f, state: e.target.value }))} className="w-full rounded-md border border-gray-300 px-2 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-gray-900" /></div>
            <div><label className="block text-xs font-medium text-gray-500 mb-1">Zip</label><input value={form.zip} onChange={(e) => setForm((f) => ({ ...f, zip: e.target.value }))} className="w-full rounded-md border border-gray-300 px-2 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-gray-900" /></div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div><label className="block text-xs font-medium text-gray-500 mb-1">Email</label><input type="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-gray-900" /></div>
            <div><label className="block text-xs font-medium text-gray-500 mb-1">Phone</label><input value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-gray-900" /></div>
          </div>
          <div className="flex gap-3 pt-1">
            <Button type="button" variant="outline" onClick={onClose} className="flex-1">Cancel</Button>
            <Button type="submit" disabled={saving} className="flex-1">{saving ? 'Creating…' : 'Create'}</Button>
          </div>
        </form>
      </div>
    </div>
  )
}
