'use client'
import { useEffect, useRef, useState } from 'react'
import { motion } from 'motion/react'
import { Button } from '@/components/ui/button'
import { X, Search, User, Plus, Trash2, Send, Receipt } from 'lucide-react'
import { toast } from 'sonner'

interface ContactRow {
  id: string
  first_name: string | null
  last_name: string | null
  email: string | null
  primary_phone: string | null
  ghl_contact_id: string | null
}
interface Item {
  name: string
  qty: string
  amount: string
}

const money = (n: number) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD' })
const iso = (d: Date) => d.toISOString().slice(0, 10)
const contactName = (c: ContactRow) => [c.first_name, c.last_name].filter(Boolean).join(' ') || c.email || 'Unnamed contact'

export function NewInvoiceModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  // Contact picker
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<ContactRow[]>([])
  const [searching, setSearching] = useState(false)
  const [contact, setContact] = useState<ContactRow | null>(null)

  // Invoice fields
  const [title, setTitle] = useState('')
  const [items, setItems] = useState<Item[]>([{ name: '', qty: '1', amount: '' }])
  const [issueDate, setIssueDate] = useState(iso(new Date()))
  const [dueDate, setDueDate] = useState(() => {
    const d = new Date()
    d.setDate(d.getDate() + 14)
    return iso(d)
  })
  const [action, setAction] = useState<'email' | 'sms' | 'sms_and_email'>('email')
  const [saving, setSaving] = useState<false | 'create' | 'send'>(false)
  const seq = useRef(0)

  // Debounced contact search.
  useEffect(() => {
    if (contact) return
    const q = query.trim()
    if (!q) { setResults([]); setSearching(false); return }
    setSearching(true)
    const mySeq = ++seq.current
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`/api/contacts?search=${encodeURIComponent(q)}`)
        const d = await r.json()
        if (seq.current !== mySeq) return // stale response
        if (!r.ok) throw new Error(d.error || 'Search failed')
        setResults((d.contacts || []).slice(0, 8))
      } catch {
        if (seq.current === mySeq) setResults([])
      } finally {
        if (seq.current === mySeq) setSearching(false)
      }
    }, 300)
    return () => clearTimeout(t)
  }, [query, contact])

  function setItem(idx: number, key: keyof Item, value: string) {
    setItems((rows) => rows.map((r, i) => (i === idx ? { ...r, [key]: value } : r)))
  }

  const total = items.reduce((sum, it) => {
    const qty = Math.max(1, Math.round(Number(it.qty) || 1))
    const amt = Number(it.amount)
    return sum + (Number.isFinite(amt) && amt > 0 ? qty * amt : 0)
  }, 0)

  const validItems = items.filter((it) => it.name.trim() && Number.isFinite(Number(it.amount)) && Number(it.amount) >= 0)
  const canSubmit = !!contact && validItems.length > 0 && !!issueDate && !!dueDate && !saving

  async function submit(sendNow: boolean) {
    if (!contact) { toast.error('Pick a contact first'); return }
    if (validItems.length === 0) { toast.error('Add at least one line item with a name and amount'); return }
    if (dueDate < issueDate) { toast.error('Due date cannot be before the issue date'); return }
    setSaving(sendNow ? 'send' : 'create')
    try {
      const r = await fetch('/api/ghl/invoices/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contact: {
            ghlContactId: contact.ghl_contact_id,
            name: contactName(contact),
            email: contact.email || undefined,
            phone: contact.primary_phone || undefined,
          },
          items: validItems.map((it) => ({
            name: it.name.trim(),
            qty: Math.max(1, Math.round(Number(it.qty) || 1)),
            amount: Number(it.amount),
          })),
          issueDate,
          dueDate,
          title: title.trim() || undefined,
          sendNow,
          action,
        }),
      })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || 'Invoice creation failed')
      if (sendNow && d.sendError) {
        toast.warning(d.sendError, { duration: 8000 })
      } else {
        toast.success(sendNow ? 'Invoice created and sent' : 'Invoice created')
      }
      onCreated()
    } catch (e: unknown) {
      toast.error((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <motion.div
        initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.15 }}
        className="w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-gray-100 p-5">
          <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2"><Receipt className="h-5 w-5 text-[#1D4ED8]" /> New Invoice</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X className="h-5 w-5" /></button>
        </div>

        <div className="p-5 space-y-5">
          {/* Contact picker */}
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Bill to *</label>
            {contact ? (
              <div className="flex items-center justify-between rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5">
                <div className="flex items-center gap-2 min-w-0">
                  <User className="h-4 w-4 text-gray-400 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-gray-800 truncate">{contactName(contact)}</p>
                    <p className="text-xs text-gray-500 truncate">{contact.email || contact.primary_phone || '—'}</p>
                  </div>
                </div>
                <button onClick={() => { setContact(null); setQuery('') }} className="text-gray-400 hover:text-gray-600 p-1" aria-label="Change contact">
                  <X className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <div className="relative">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
                <input
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search contacts by name, email or phone…"
                  className="w-full rounded-lg border border-gray-300 pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                {(searching || results.length > 0 || query.trim()) && (
                  <div className="absolute z-10 mt-1 w-full rounded-lg border border-gray-200 bg-white shadow-lg max-h-56 overflow-y-auto">
                    {searching ? (
                      <p className="px-3 py-2.5 text-sm text-gray-400">Searching…</p>
                    ) : results.length === 0 ? (
                      query.trim() ? <p className="px-3 py-2.5 text-sm text-gray-400">No contacts found.</p> : null
                    ) : (
                      results.map((c) => {
                        const linked = !!c.ghl_contact_id
                        return (
                          <button
                            key={c.id}
                            disabled={!linked}
                            onClick={() => { setContact(c); setResults([]) }}
                            className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <span className="min-w-0">
                              <span className="block text-sm font-medium text-gray-800 truncate">{contactName(c)}</span>
                              <span className="block text-xs text-gray-500 truncate">{c.email || c.primary_phone || '—'}</span>
                            </span>
                            {!linked && <span className="shrink-0 text-[11px] text-amber-600">Not linked to CRM</span>}
                          </button>
                        )
                      })
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Title */}
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Title (optional)</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Consultation — March"
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {/* Line items */}
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Line items *</label>
            <div className="space-y-2">
              {items.map((it, i) => (
                <div key={i} className="flex items-center gap-2">
                  <input
                    value={it.name}
                    onChange={(e) => setItem(i, 'name', e.target.value)}
                    placeholder="Item name"
                    className="flex-1 min-w-0 rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <input
                    type="number" min="1" step="1"
                    value={it.qty}
                    onChange={(e) => setItem(i, 'qty', e.target.value)}
                    className="w-16 rounded-lg border border-gray-300 px-2 py-2 text-sm text-center focus:outline-none focus:ring-2 focus:ring-blue-500"
                    aria-label="Quantity"
                  />
                  <div className="relative w-28">
                    <span className="absolute left-2.5 top-2 text-sm text-gray-400">$</span>
                    <input
                      type="number" min="0" step="0.01"
                      value={it.amount}
                      onChange={(e) => setItem(i, 'amount', e.target.value)}
                      placeholder="0.00"
                      className="w-full rounded-lg border border-gray-300 pl-6 pr-2 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                      aria-label="Unit amount"
                    />
                  </div>
                  <button
                    onClick={() => setItems((rows) => rows.filter((_, idx) => idx !== i))}
                    disabled={items.length === 1}
                    className="text-gray-400 hover:text-red-600 p-1 disabled:opacity-30 disabled:hover:text-gray-400"
                    aria-label="Remove line item"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
            <div className="mt-2 flex items-center justify-between">
              <button
                onClick={() => setItems((rows) => [...rows, { name: '', qty: '1', amount: '' }])}
                className="inline-flex items-center gap-1 text-sm font-medium text-blue-600 hover:text-blue-700"
              >
                <Plus className="h-4 w-4" /> Add item
              </button>
              <p className="text-sm text-gray-600">Total <span className="font-semibold text-gray-900">{money(total)}</span></p>
            </div>
          </div>

          {/* Dates + delivery */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Issue date</label>
              <input type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Due date</label>
              <input type="date" value={dueDate} min={issueDate} onChange={(e) => setDueDate(e.target.value)}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Send via</label>
              <select value={action} onChange={(e) => setAction(e.target.value as typeof action)}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                <option value="email">Email</option>
                <option value="sms">SMS</option>
                <option value="sms_and_email">Email + SMS</option>
              </select>
            </div>
          </div>

          {/* Actions */}
          <div className="flex flex-col sm:flex-row gap-3 pt-1">
            <Button type="button" variant="outline" onClick={onClose} className="sm:flex-1">Cancel</Button>
            <Button type="button" variant="outline" disabled={!canSubmit} onClick={() => submit(false)} className="sm:flex-1">
              {saving === 'create' ? 'Creating…' : 'Create'}
            </Button>
            <Button type="button" disabled={!canSubmit} onClick={() => submit(true)} className="sm:flex-1 bg-blue-600 text-white hover:bg-blue-700">
              <Send className="h-4 w-4" /> {saving === 'send' ? 'Sending…' : 'Create & Send'}
            </Button>
          </div>
        </div>
      </motion.div>
    </div>
  )
}
