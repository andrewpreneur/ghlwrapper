'use client'
import { useState } from 'react'
import { Contact } from '@/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { X } from 'lucide-react'
import { toast } from 'sonner'

interface NewContactModalProps {
  onClose: () => void
  onCreated: (contact: Contact) => void
}

export function NewContactModal({ onClose, onCreated }: NewContactModalProps) {
  const [loading, setLoading] = useState(false)
  const [form, setForm] = useState({
    first_name: '',
    last_name: '',
    date_of_birth: '',
    email: '',
    primary_phone: '',
    preferred_contact_method: 'SMS',
    status: 'Active',
  })

  function set(key: string, value: string) {
    setForm((f) => ({ ...f, [key]: value }))
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    try {
      const res = await fetch('/api/contacts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      const data = await res.json()
      if (data.error) throw new Error(data.error)
      toast.success('Contact created successfully')
      if (data.crm_warning) toast.warning(data.crm_warning, { duration: 8000 })
      onCreated(data.contact)
    } catch (e: unknown) {
      toast.error((e as Error).message || 'Failed to create contact')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl w-full max-w-lg shadow-2xl">
        <div className="flex items-center justify-between p-6 border-b border-gray-100">
          <h2 className="text-lg font-semibold text-gray-900">New Contact</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600">
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label>First Name *</Label>
              <Input required value={form.first_name} onChange={(e) => set('first_name', e.target.value)} className="mt-1" />
            </div>
            <div>
              <Label>Last Name *</Label>
              <Input required value={form.last_name} onChange={(e) => set('last_name', e.target.value)} className="mt-1" />
            </div>
          </div>

          <div>
            <Label>Date of Birth</Label>
            <Input type="date" value={form.date_of_birth} onChange={(e) => set('date_of_birth', e.target.value)} className="mt-1" />
          </div>

          <div>
            <Label>Email</Label>
            <Input type="email" value={form.email} onChange={(e) => set('email', e.target.value)} className="mt-1" />
          </div>

          <div>
            <Label>Primary Phone *</Label>
            <Input required value={form.primary_phone} onChange={(e) => set('primary_phone', e.target.value)} className="mt-1" placeholder="(555) 000-0000" />
          </div>

          <div>
            <Label>Preferred Contact</Label>
            <select
              value={form.preferred_contact_method}
              onChange={(e) => set('preferred_contact_method', e.target.value)}
              className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-gray-900"
            >
              <option>SMS</option>
              <option>Email</option>
              <option>Phone</option>
            </select>
          </div>

          <div className="flex gap-3 pt-2">
            <Button type="button" variant="outline" onClick={onClose} className="flex-1">
              Cancel
            </Button>
            <Button type="submit" disabled={loading} className="flex-1">
              {loading ? 'Creating...' : 'Create Contact'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}
