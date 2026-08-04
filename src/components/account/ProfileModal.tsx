'use client'
import { useState, useEffect } from 'react'
import { X, User } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { toast } from 'sonner'

// Self-service profile editor — any user can update their own name/email/phone.
export function ProfileModal({ onClose }: { onClose: () => void }) {
  const [form, setForm] = useState({ full_name: '', email: '', phone: '' })
  const [role, setRole] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    fetch('/api/profile')
      .then((r) => r.json())
      .then((d) => {
        const p = d.profile || {}
        setForm({ full_name: p.full_name || '', email: p.email || '', phone: p.phone || '' })
        setRole(p.role || '')
      })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  function set(k: string, v: string) { setForm((f) => ({ ...f, [k]: v })) }

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    try {
      const r = await fetch('/api/profile', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form),
      })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || 'Could not save')
      toast.success('Profile updated')
      onClose()
      setTimeout(() => window.location.reload(), 250) // refresh sidebar name/email
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-gray-100 p-6">
          <div className="flex items-center gap-2">
            <User className="h-5 w-5 text-[#0a0a0a]" />
            <h2 className="text-lg font-semibold">My Profile</h2>
          </div>
          <button onClick={onClose}><X className="h-5 w-5 text-gray-400" /></button>
        </div>
        {loading ? (
          <div className="p-6 text-sm text-gray-400">Loading…</div>
        ) : (
          <form onSubmit={save} className="space-y-4 p-6">
            <div>
              <Label>Full Name</Label>
              <Input value={form.full_name} onChange={(e) => set('full_name', e.target.value)} className="mt-1" placeholder="Jane Smith" />
            </div>
            <div>
              <Label>Email</Label>
              <Input type="email" value={form.email} onChange={(e) => set('email', e.target.value)} className="mt-1" />
              <p className="mt-1 text-xs text-gray-400">You’ll use this to sign in.</p>
            </div>
            <div>
              <Label>Phone</Label>
              <Input value={form.phone} onChange={(e) => set('phone', e.target.value)} className="mt-1" placeholder="(555) 000-0000" />
            </div>
            {role && <p className="text-xs text-gray-400">Role: <span className="font-medium">{role}</span> (set by an admin)</p>}
            <div className="flex gap-3 pt-1">
              <Button type="button" variant="outline" onClick={onClose} className="flex-1">Cancel</Button>
              <Button type="submit" disabled={saving} className="flex-1">{saving ? 'Saving…' : 'Save'}</Button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
