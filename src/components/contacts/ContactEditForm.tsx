'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Contact } from '@/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { toast } from 'sonner'
import { ArrowLeft } from 'lucide-react'
import Link from 'next/link'

export function ContactEditForm({ contact }: { contact: Contact }) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [form, setForm] = useState({
    first_name: contact.first_name || '',
    last_name: contact.last_name || '',
    email: contact.email || '',
    primary_phone: contact.primary_phone || '',
    alternate_phone: contact.alternate_phone || '',
    date_of_birth: contact.date_of_birth || '',
    address_street: contact.address_street || '',
    address_city: contact.address_city || '',
    address_state: contact.address_state || '',
    address_zip: contact.address_zip || '',
    preferred_contact_method: contact.preferred_contact_method || 'SMS',
    status: contact.status || 'Active',
  })

  function set(k: string, v: string) { setForm((f) => ({ ...f, [k]: v })) }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    try {
      const res = await fetch(`/api/contacts/${contact.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      const data = await res.json()
      if (data.error) throw new Error(data.error)
      toast.success('Contact updated')
      router.push(`/contacts/${contact.id}`)
    } catch (e: unknown) {
      toast.error((e as Error).message || 'Update failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="p-6 space-y-6 max-w-2xl">
      <div>
        <Link href={`/contacts/${contact.id}`} className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-700 mb-4">
          <ArrowLeft className="h-4 w-4" /> Back
        </Link>
        <h1 className="text-2xl font-bold text-gray-900">Edit Contact</h1>
        <p className="text-sm text-gray-500">{contact.first_name} {contact.last_name}</p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        <section className="bg-white rounded-xl border border-gray-200 p-5 space-y-4">
          <h2 className="font-semibold text-gray-800">Demographics</h2>
          <div className="grid grid-cols-2 gap-4">
            <div><Label>First Name *</Label><Input required value={form.first_name} onChange={(e) => set('first_name', e.target.value)} className="mt-1" /></div>
            <div><Label>Last Name *</Label><Input required value={form.last_name} onChange={(e) => set('last_name', e.target.value)} className="mt-1" /></div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div><Label>Date of Birth</Label><Input type="date" value={form.date_of_birth} onChange={(e) => set('date_of_birth', e.target.value)} className="mt-1" /></div>
            <div>
              <Label>Status</Label>
              <select value={form.status} onChange={(e) => set('status', e.target.value)} className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none">
                <option>Active</option>
                <option>Inactive</option>
              </select>
            </div>
          </div>
        </section>

        <section className="bg-white rounded-xl border border-gray-200 p-5 space-y-4">
          <h2 className="font-semibold text-gray-800">Contact</h2>
          <div className="grid grid-cols-2 gap-4">
            <div><Label>Email</Label><Input type="email" value={form.email} onChange={(e) => set('email', e.target.value)} className="mt-1" /></div>
            <div><Label>Primary Phone *</Label><Input required value={form.primary_phone} onChange={(e) => set('primary_phone', e.target.value)} className="mt-1" /></div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div><Label>Alternate Phone</Label><Input value={form.alternate_phone} onChange={(e) => set('alternate_phone', e.target.value)} className="mt-1" /></div>
            <div>
              <Label>Preferred Contact</Label>
              <select value={form.preferred_contact_method} onChange={(e) => set('preferred_contact_method', e.target.value)} className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none">
                <option value="SMS">SMS</option>
                <option value="Email">Email</option>
                <option value="Phone">Phone</option>
              </select>
            </div>
          </div>
        </section>

        <section className="bg-white rounded-xl border border-gray-200 p-5 space-y-4">
          <h2 className="font-semibold text-gray-800">Address</h2>
          <div><Label>Street</Label><Input value={form.address_street} onChange={(e) => set('address_street', e.target.value)} className="mt-1" /></div>
          <div className="grid grid-cols-3 gap-4">
            <div><Label>City</Label><Input value={form.address_city} onChange={(e) => set('address_city', e.target.value)} className="mt-1" /></div>
            <div><Label>State</Label><Input value={form.address_state} onChange={(e) => set('address_state', e.target.value)} className="mt-1" /></div>
            <div><Label>ZIP</Label><Input value={form.address_zip} onChange={(e) => set('address_zip', e.target.value)} className="mt-1" /></div>
          </div>
        </section>

        <div className="flex gap-3">
          <Button type="button" variant="outline" onClick={() => router.back()}>Cancel</Button>
          <Button type="submit" disabled={loading}>{loading ? 'Saving...' : 'Save Changes'}</Button>
        </div>
      </form>
    </div>
  )
}
