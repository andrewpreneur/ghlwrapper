'use client'
import { useState, useEffect, useRef, useCallback } from 'react'
import { Contact } from '@/types'
import { formatDate, age, formatPhone } from '@/lib/utils'
import { Search, Plus, UserCheck, UserX, ChevronRight, ChevronLeft, Pencil, X, User, MessageCircle, SlidersHorizontal, Trash2, Bookmark } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import Link from 'next/link'
import { toast } from 'sonner'
import { NewContactModal } from './NewContactModal'
import { crmContactUrl } from '@/lib/crm/contactUrl'
import { FILTER_FIELDS, OPERATORS, type ContactFilter, type FilterOperator } from '@/lib/contacts/filters'

interface SavedList { id: string; name: string; filters: ContactFilter[] }
interface ContactsClientProps {
  contacts: Contact[]
  total: number
  pageSize: number
  crmLocationId?: string | null
}

const PAGE_SIZES = [20, 50, 100]

// Treat placeholder "Unknown" (from CRM contacts with no name) as blank.
const cleanName = (v?: string | null) =>
  v && v.trim() && v.trim().toLowerCase() !== 'unknown' ? v.trim() : ''
const displayName = (p: Contact) => [cleanName(p.first_name), cleanName(p.last_name)].filter(Boolean).join(' ')

const fieldLabel = (f: string) => FILTER_FIELDS.find((x) => x.field === f)?.label || f
const opLabel = (o: string) => OPERATORS.find((x) => x.value === o)?.label || o

export function ContactsClient({ contacts: initial, total: initialTotal, pageSize: initialPageSize, crmLocationId }: ContactsClientProps) {
  const [contacts, setContacts] = useState(initial)
  const [total, setTotal] = useState(initialTotal)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(initialPageSize || 20)
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'Active' | 'Inactive'>('all')
  const [filters, setFilters] = useState<ContactFilter[]>([])
  const [loading, setLoading] = useState(false)
  const [showNew, setShowNew] = useState(false)
  const [editContact, setEditContact] = useState<Contact | null>(null)
  const [showFilters, setShowFilters] = useState(false)
  const [lists, setLists] = useState<SavedList[]>([])
  const [activeListId, setActiveListId] = useState<string>('')
  const [savePrompt, setSavePrompt] = useState<ContactFilter[] | null>(null)

  const didMount = useRef(false)

  // Debounce the search box; searching resets to the first page.
  useEffect(() => {
    const t = setTimeout(() => { setDebouncedSearch(search); setPage(1) }, 300)
    return () => clearTimeout(t)
  }, [search])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const p = new URLSearchParams()
      p.set('page', String(page))
      p.set('pageSize', String(pageSize))
      if (debouncedSearch) p.set('search', debouncedSearch)
      if (statusFilter !== 'all') p.set('status', statusFilter)
      if (filters.length) p.set('filters', JSON.stringify(filters))
      const r = await fetch(`/api/contacts?${p.toString()}`)
      const d = await r.json()
      if (d.error) throw new Error(d.error)
      setContacts(d.contacts || [])
      setTotal(d.total ?? 0)
    } catch (e) {
      toast.error((e as Error).message || 'Could not load contacts')
    } finally {
      setLoading(false)
    }
  }, [page, pageSize, debouncedSearch, statusFilter, filters])

  // Fetch on any query change (skip the first render — SSR already loaded page 1).
  useEffect(() => {
    if (!didMount.current) { didMount.current = true; return }
    load()
  }, [load])

  // Auto-sync: when the SSR data refreshes (background CRM sync → router.refresh),
  // adopt it — but only in the default view, so active filters/pages aren't disrupted.
  useEffect(() => {
    const isDefaultView = page === 1 && !debouncedSearch && statusFilter === 'all' && filters.length === 0 && !activeListId
    if (isDefaultView) { setContacts(initial); setTotal(initialTotal) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial, initialTotal])

  // Load this user's saved Contact Lists for the active location.
  useEffect(() => {
    fetch('/api/contact-lists')
      .then((r) => r.json())
      .then((d) => { if (Array.isArray(d.lists)) setLists(d.lists) })
      .catch(() => {})
  }, [])

  function setPageSizeReset(n: number) { setPageSize(n); setPage(1) }
  function setStatusReset(s: 'all' | 'Active' | 'Inactive') { setStatusFilter(s); setPage(1) }

  function applyFilters(next: ContactFilter[], fromList?: string) {
    setFilters(next)
    setPage(1)
    setActiveListId(fromList || '')
  }

  function selectList(id: string) {
    if (!id) { applyFilters([]); return }
    const list = lists.find((l) => l.id === id)
    if (list) applyFilters(Array.isArray(list.filters) ? list.filters : [], id)
  }

  async function saveList(name: string, f: ContactFilter[]) {
    try {
      const r = await fetch('/api/contact-lists', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, filters: f }),
      })
      const d = await r.json()
      if (!r.ok || d.error) throw new Error(d.error || 'Could not save list')
      setLists((prev) => [...prev, d.list].sort((a, b) => a.name.localeCompare(b.name)))
      setActiveListId(d.list.id)
      toast.success(`Saved “${name}”`)
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  async function deleteList(id: string) {
    try {
      await fetch(`/api/contact-lists?id=${id}`, { method: 'DELETE' })
      setLists((prev) => prev.filter((l) => l.id !== id))
      if (activeListId === id) applyFilters([])
      toast.success('List deleted')
    } catch (e) {
      toast.error((e as Error).message)
    }
  }


  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const rangeStart = total === 0 ? 0 : (page - 1) * pageSize + 1
  const rangeEnd = Math.min(page * pageSize, total)

  function removeFilter(i: number) {
    const next = filters.filter((_, idx) => idx !== i)
    applyFilters(next)
  }

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Contacts</h1>
          <p className="text-sm text-gray-500">
            {total.toLocaleString()} contact{total === 1 ? '' : 's'}
            {(filters.length > 0 || statusFilter !== 'all' || debouncedSearch) && ' (filtered)'}
          </p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" onClick={() => setShowNew(true)}>
            <Plus className="h-4 w-4" />
            New Contact
          </Button>
        </div>
      </div>

      {/* Search + status + Filters button */}
      <div className="flex gap-3 flex-wrap">
        <div className="relative flex-1 min-w-48">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
          <input
            type="text"
            placeholder="Search by name, email, or phone..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
          />
        </div>
        <button
          onClick={() => setShowFilters(true)}
          className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium ${
            filters.length ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50'
          }`}
        >
          <SlidersHorizontal className="h-4 w-4" />
          Filters{filters.length ? ` (${filters.length})` : ''}
        </button>
        <div className="flex rounded-lg border border-gray-300 overflow-hidden">
          {(['all', 'Active', 'Inactive'] as const).map((s) => (
            <button
              key={s}
              onClick={() => setStatusReset(s)}
              className={`px-4 py-2 text-sm font-medium ${
                statusFilter === s
                  ? 'bg-blue-600 text-white'
                  : 'bg-white text-gray-700 hover:bg-gray-50'
              }`}
            >
              {s === 'all' ? 'All' : s}
            </button>
          ))}
        </div>
      </div>

      {/* Saved Contact Lists selector (under the search bar) */}
      <div className="flex flex-wrap items-center gap-2">
        <Bookmark className="h-4 w-4 text-gray-400" />
        <span className="text-xs font-medium text-gray-500">Contact Lists:</span>
        <select
          value={activeListId}
          onChange={(e) => selectList(e.target.value)}
          className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <option value="">All contacts</option>
          {lists.map((l) => (
            <option key={l.id} value={l.id}>{l.name}</option>
          ))}
        </select>
        {activeListId && (
          <button
            onClick={() => deleteList(activeListId)}
            title="Delete this list"
            className="rounded p-1.5 text-gray-400 hover:bg-red-50 hover:text-red-600"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Active advanced-filter chips */}
      {filters.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {filters.map((f, i) => (
            <span key={i} className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-3 py-1 text-xs text-gray-700">
              <span className="font-medium">{fieldLabel(f.field)}</span>
              <span className="text-gray-400">{opLabel(f.operator)}</span>
              {f.value ? <span className="font-medium">“{f.value}”</span> : null}
              <button onClick={() => removeFilter(i)} className="ml-1 text-gray-400 hover:text-gray-700"><X className="h-3 w-3" /></button>
            </span>
          ))}
          <button onClick={() => applyFilters([])} className="text-xs font-medium text-blue-600 hover:underline">Clear all</button>
        </div>
      )}

      {/* Table (scrolls horizontally on small screens instead of overflowing) */}
      <div className="bg-white rounded-xl border border-gray-200 overflow-x-auto">
        <table className="w-full min-w-[560px]">
          <thead>
            <tr className="border-b border-gray-100 bg-gray-50">
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Name</th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide hidden sm:table-cell">Phone</th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide hidden md:table-cell">DOB / Age</th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Status</th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide hidden lg:table-cell">CRM</th>
              <th className="w-8"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {contacts.length === 0 ? (
              <tr>
                <td colSpan={6} className="text-center py-12 text-gray-400">
                  <p className="text-sm">{loading ? 'Loading…' : 'No contacts found'}</p>
                  {!loading && total === 0 && filters.length === 0 && !debouncedSearch && (
                    <p className="text-xs mt-1">Click &quot;Sync from CRM&quot; to import contacts</p>
                  )}
                </td>
              </tr>
            ) : contacts.map((contact) => {
              const ini = (cleanName(contact.first_name)[0] || '') + (cleanName(contact.last_name)[0] || '')
              const crmUrl = crmContactUrl(crmLocationId, contact.ghl_contact_id)
              return (
              <tr key={contact.id} className="group hover:bg-gray-50 transition-colors">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <Link href={`/contacts/${contact.id}`} className="flex min-w-0 flex-1 items-center gap-3">
                      <div className="h-9 w-9 rounded-full bg-blue-100 flex items-center justify-center text-sm font-semibold text-blue-600 shrink-0">
                        {ini || <User className="h-4 w-4 text-blue-400" />}
                      </div>
                      <div className="min-w-0">
                        {/* Blank (but reserve the space) when there's no name */}
                        <p className="min-h-[1.125rem] text-sm font-medium text-gray-900 truncate">{displayName(contact)}</p>
                        <p className="min-h-[1rem] text-xs text-gray-500 truncate">{contact.email || ''}</p>
                      </div>
                    </Link>
                    <button
                      onClick={() => setEditContact(contact)}
                      title="Quick edit name, email, phone, DOB"
                      className="shrink-0 rounded p-1 text-gray-400 opacity-0 transition-opacity hover:bg-gray-200 hover:text-gray-600 group-hover:opacity-100"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    {crmUrl && (
                      <a
                        href={crmUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        title="Open conversation in CRM"
                        className="hidden lg:inline-flex shrink-0 rounded p-1 text-[#2a779b] hover:bg-blue-50"
                      >
                        <MessageCircle className="h-4 w-4" />
                      </a>
                    )}
                  </div>
                </td>
                <td className="px-4 py-3 hidden sm:table-cell">
                  <p className="text-sm text-gray-700">{formatPhone(contact.primary_phone)}</p>
                  <p className="text-xs text-gray-400">{contact.preferred_contact_method || 'any'}</p>
                </td>
                <td className="px-4 py-3 hidden md:table-cell">
                  <p className="text-sm text-gray-700">
                    {contact.date_of_birth ? formatDate(contact.date_of_birth, 'MM/dd/yyyy') : '—'}
                  </p>
                  <p className="text-xs text-gray-400">
                    {age(contact.date_of_birth) != null ? `${age(contact.date_of_birth)} yrs` : ''}
                  </p>
                </td>
                <td className="px-4 py-3">
                  <Badge variant={contact.status === 'Active' ? 'success' : 'secondary'}>
                    {contact.status}
                  </Badge>
                </td>
                <td className="px-4 py-3 hidden lg:table-cell">
                  {contact.ghl_contact_id ? (
                    <Badge variant="default" className="text-xs">
                      <UserCheck className="h-3 w-3 mr-1" />
                      Linked
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="text-xs">
                      <UserX className="h-3 w-3 mr-1" />
                      Not linked
                    </Badge>
                  )}
                </td>
                <td className="px-4 py-3">
                  <Link href={`/contacts/${contact.id}`}>
                    <ChevronRight className="h-4 w-4 text-gray-400" />
                  </Link>
                </td>
              </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {/* Pagination (bottom-right) */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm text-gray-500">
          <span>Rows per page:</span>
          <select
            value={pageSize}
            onChange={(e) => setPageSizeReset(Number(e.target.value))}
            className="rounded-lg border border-gray-300 bg-white px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            {PAGE_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </div>
        <div className="flex items-center gap-3 text-sm text-gray-600 sm:ml-auto">
          <span>{rangeStart.toLocaleString()}–{rangeEnd.toLocaleString()} of {total.toLocaleString()}</span>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1 || loading}
              className="inline-flex items-center rounded-lg border border-gray-300 bg-white p-1.5 text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="px-2 text-sm">Page {page} of {totalPages}</span>
            <button
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages || loading}
              className="inline-flex items-center rounded-lg border border-gray-300 bg-white p-1.5 text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {showFilters && (
        <FilterBuilder
          initial={filters}
          onClose={() => setShowFilters(false)}
          onApply={(next) => {
            applyFilters(next)
            setShowFilters(false)
            if (next.length > 0) setSavePrompt(next)
          }}
        />
      )}

      {savePrompt && (
        <SaveListPrompt
          onClose={() => setSavePrompt(null)}
          onSave={(name) => { saveList(name, savePrompt); setSavePrompt(null) }}
        />
      )}

      {showNew && (
        <NewContactModal
          onClose={() => setShowNew(false)}
          onCreated={(p) => {
            setContacts((prev) => [p, ...prev])
            setShowNew(false)
          }}
        />
      )}

      {editContact && (
        <QuickEditContact
          contact={editContact}
          onClose={() => setEditContact(null)}
          onSaved={(updated) => {
            setContacts((prev) => prev.map((p) => (p.id === updated.id ? { ...p, ...updated } : p)))
            setEditContact(null)
          }}
        />
      )}
    </div>
  )
}

function QuickEditContact({ contact, onClose, onSaved }: {
  contact: Contact
  onClose: () => void
  onSaved: (p: Contact) => void
}) {
  const [form, setForm] = useState({
    first_name: cleanName(contact.first_name),
    last_name: cleanName(contact.last_name),
    email: contact.email || '',
    primary_phone: contact.primary_phone || '',
    date_of_birth: contact.date_of_birth ? String(contact.date_of_birth).slice(0, 10) : '',
  })
  const [saving, setSaving] = useState(false)
  function set(k: string, v: string) { setForm((f) => ({ ...f, [k]: v })) }

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    try {
      const r = await fetch(`/api/contacts/${contact.id}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form),
      })
      const d = await r.json()
      if (!r.ok || d.error) throw new Error(d.error || 'Could not save')
      toast.success('Contact updated')
      onSaved(d.contact)
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-gray-100 p-6">
          <h2 className="text-lg font-semibold">Edit Contact</h2>
          <button onClick={onClose}><X className="h-5 w-5 text-gray-400" /></button>
        </div>
        <form onSubmit={save} className="space-y-4 p-6">
          <div className="grid grid-cols-2 gap-3">
            <div><Label>First Name</Label><Input value={form.first_name} onChange={(e) => set('first_name', e.target.value)} className="mt-1" /></div>
            <div><Label>Last Name</Label><Input value={form.last_name} onChange={(e) => set('last_name', e.target.value)} className="mt-1" /></div>
          </div>
          <div><Label>Email</Label><Input type="email" value={form.email} onChange={(e) => set('email', e.target.value)} className="mt-1" /></div>
          <div><Label>Phone</Label><Input value={form.primary_phone} onChange={(e) => set('primary_phone', e.target.value)} className="mt-1" placeholder="(555) 000-0000" /></div>
          <div><Label>Date of Birth</Label><Input type="date" value={form.date_of_birth} onChange={(e) => set('date_of_birth', e.target.value)} className="mt-1" /></div>
          <div className="flex gap-3 pt-1">
            <Button type="button" variant="outline" onClick={onClose} className="flex-1">Cancel</Button>
            <Button type="submit" disabled={saving} className="flex-1">{saving ? 'Saving…' : 'Save'}</Button>
          </div>
        </form>
      </div>
    </div>
  )
}

// Advanced filter builder — rows of field / operator / value.
function FilterBuilder({ initial, onClose, onApply }: {
  initial: ContactFilter[]
  onClose: () => void
  onApply: (filters: ContactFilter[]) => void
}) {
  const [rows, setRows] = useState<ContactFilter[]>(
    initial.length ? initial.map((f) => ({ ...f })) : [{ field: FILTER_FIELDS[0].field, operator: 'is', value: '' }]
  )

  function update(i: number, patch: Partial<ContactFilter>) {
    setRows((prev) => prev.map((r, idx) => (idx === i ? { ...r, ...patch } : r)))
  }
  function addRow() { setRows((prev) => [...prev, { field: FILTER_FIELDS[0].field, operator: 'is', value: '' }]) }
  function removeRow(i: number) { setRows((prev) => prev.filter((_, idx) => idx !== i)) }

  function apply() {
    // Drop rows whose operator needs a value but has none.
    const cleaned = rows.filter((r) => {
      const op = OPERATORS.find((o) => o.value === r.operator)
      return op && (!op.needsValue || (r.value ?? '').trim())
    }).map((r) => ({ field: r.field, operator: r.operator, value: r.value?.trim() || undefined }))
    onApply(cleaned)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-2xl rounded-2xl bg-white shadow-2xl max-h-[85vh] flex flex-col">
        <div className="flex items-center justify-between border-b border-gray-100 p-5">
          <h2 className="text-lg font-semibold">Filter contacts</h2>
          <button onClick={onClose}><X className="h-5 w-5 text-gray-400" /></button>
        </div>
        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {rows.map((row, i) => {
            const op = OPERATORS.find((o) => o.value === row.operator)
            return (
              <div key={i} className="flex flex-wrap items-center gap-2">
                <select
                  value={row.field}
                  onChange={(e) => update(i, { field: e.target.value })}
                  className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 min-w-[140px]"
                >
                  {FILTER_FIELDS.map((f) => <option key={f.field} value={f.field}>{f.label}</option>)}
                </select>
                <select
                  value={row.operator}
                  onChange={(e) => update(i, { operator: e.target.value as FilterOperator })}
                  className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {OPERATORS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
                {op?.needsValue && (
                  <input
                    type="text"
                    value={row.value || ''}
                    onChange={(e) => update(i, { value: e.target.value })}
                    placeholder="value"
                    className="flex-1 min-w-[120px] rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                )}
                <button
                  onClick={() => removeRow(i)}
                  className="rounded p-2 text-gray-400 hover:bg-red-50 hover:text-red-600"
                  title="Remove condition"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            )
          })}
          <button onClick={addRow} className="inline-flex items-center gap-1 text-sm font-medium text-blue-600 hover:underline">
            <Plus className="h-4 w-4" /> Add condition
          </button>
        </div>
        <div className="flex justify-between gap-3 border-t border-gray-100 p-5">
          <Button type="button" variant="outline" onClick={() => onApply([])}>Clear</Button>
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="button" onClick={apply}>Apply filters</Button>
          </div>
        </div>
      </div>
    </div>
  )
}

// After applying filters, offer to save them as a named Contact List.
function SaveListPrompt({ onClose, onSave }: { onClose: () => void; onSave: (name: string) => void }) {
  const [name, setName] = useState('')
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-sm rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-gray-100 p-5">
          <h2 className="text-base font-semibold">Save as Contact List?</h2>
          <button onClick={onClose}><X className="h-5 w-5 text-gray-400" /></button>
        </div>
        <div className="p-5 space-y-4">
          <p className="text-sm text-gray-500">Save these filters as a reusable list you can pick from the dropdown.</p>
          <div>
            <Label>List name</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Hot leads" className="mt-1" autoFocus />
          </div>
          <div className="flex gap-3 pt-1">
            <Button type="button" variant="outline" onClick={onClose} className="flex-1">Not now</Button>
            <Button type="button" disabled={!name.trim()} onClick={() => onSave(name.trim())} className="flex-1">Save list</Button>
          </div>
        </div>
      </div>
    </div>
  )
}

