'use client'
import { useState } from 'react'
import { Pencil, Check, X } from 'lucide-react'
import { formatPhone, formatDate } from '@/lib/utils'
import { toast } from 'sonner'

type FieldType = 'text' | 'email' | 'tel' | 'date' | 'select'

// Click-to-edit field on the contact detail screen. Displays a value; click it
// to edit inline; a Save button appears. No global "Edit" mode needed.
export function EditableField({ contactId, field, label, value, type = 'text', options, className, onSaved }: {
  contactId: string
  field: string
  label: string
  value: string | null
  type?: FieldType
  options?: string[]
  className?: string
  onSaved?: (value: string) => void
}) {
  const [editing, setEditing] = useState(false)
  const [current, setCurrent] = useState<string | null>(value)
  const [val, setVal] = useState(value ?? '')
  const [saving, setSaving] = useState(false)

  function display(v: string | null): string {
    if (!v) return ''
    if (type === 'tel') return formatPhone(v)
    if (type === 'date') return formatDate(v, 'MM/dd/yyyy')
    return v
  }

  async function save() {
    setSaving(true)
    try {
      const r = await fetch(`/api/contacts/${contactId}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ [field]: val }),
      })
      const d = await r.json()
      if (!r.ok || d.error) throw new Error(d.error || 'Could not save')
      setCurrent(val || null)
      setEditing(false)
      onSaved?.(val)
      toast.success(`${label} updated`)
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className={className}>
      <p className="text-xs text-gray-500">{label}</p>
      {editing ? (
        <div className="mt-0.5 flex items-center gap-1.5">
          {type === 'select' ? (
            <select
              autoFocus
              value={val}
              onChange={(e) => setVal(e.target.value)}
              className="flex-1 rounded-md border border-gray-400 px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-gray-300"
            >
              <option value="">—</option>
              {(options || []).map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
          ) : (
            <input
              autoFocus
              type={type === 'date' ? 'date' : type}
              value={type === 'date' ? (val ? String(val).slice(0, 10) : '') : val}
              onChange={(e) => setVal(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') save(); if (e.key === 'Escape') setEditing(false) }}
              className="flex-1 rounded-md border border-gray-400 px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-gray-300"
            />
          )}
          <button onClick={save} disabled={saving} title="Save" className="rounded-md bg-[#0a0a0a] p-1.5 text-white hover:bg-[#20627f] disabled:opacity-50">
            <Check className="h-3.5 w-3.5" />
          </button>
          <button onClick={() => setEditing(false)} title="Cancel" className="rounded-md p-1.5 text-gray-400 hover:bg-gray-100">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : (
        <button
          onClick={() => { setVal(current ?? ''); setEditing(true) }}
          title="Click to edit"
          className="group/ef -mx-1 mt-0.5 flex w-full items-center gap-1.5 rounded px-1 py-0.5 text-left text-sm text-gray-900 hover:bg-gray-100"
        >
          <span className={display(current) ? '' : 'text-gray-300'}>{display(current) || '—'}</span>
          <Pencil className="h-3 w-3 shrink-0 text-gray-300 opacity-0 transition-opacity group-hover/ef:opacity-100" />
        </button>
      )}
    </div>
  )
}
