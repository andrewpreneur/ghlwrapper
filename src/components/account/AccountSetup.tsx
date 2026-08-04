'use client'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { toast } from 'sonner'

// First-login nudge: if the user has no name yet, ask for it before anything else.
export function AccountSetup({ hasName }: { hasName: boolean }) {
  const [open, setOpen] = useState(!hasName)
  const [name, setName] = useState('')
  const [saving, setSaving] = useState(false)

  if (!open) return null

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) { toast.error('Please enter your name'); return }
    setSaving(true)
    try {
      const r = await fetch('/api/profile', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ full_name: name.trim() }),
      })
      if (!r.ok) throw new Error((await r.json()).error || 'Could not save')
      setOpen(false)
      setTimeout(() => window.location.reload(), 250)
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[130] flex items-center justify-center bg-black/60 p-4">
      <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl">
        <h2 className="text-lg font-bold text-gray-900">Quick thing to finish setting up your account 👋</h2>
        <p className="mt-1 text-sm text-gray-500">What should we call you? This shows on your notes and schedule.</p>
        <form onSubmit={save} className="mt-4 space-y-3">
          <div>
            <Label>Your name</Label>
            <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} className="mt-1" placeholder="Jane Smith" />
          </div>
          <Button type="submit" disabled={saving} className="w-full">{saving ? 'Saving…' : 'Save & continue'}</Button>
        </form>
      </div>
    </div>
  )
}
