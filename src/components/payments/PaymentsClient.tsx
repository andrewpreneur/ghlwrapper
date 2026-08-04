'use client'
import { useEffect, useState, useCallback } from 'react'
import { Button } from '@/components/ui/button'
import { RefreshCw, CreditCard, CheckCircle2, Clock, AlertTriangle, ShoppingBag, Repeat, Ticket, Receipt, User, Plus, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import { NewInvoiceModal } from '@/components/payments/NewInvoiceModal'

interface Order { ghl_order_id: string; contact_name: string | null; amount: number | null; subtotal: number | null; discount: number | null; currency: string | null; status: string | null; payment_status: string | null; total_products: number | null; source_name: string | null; created_at_ghl: string | null }
interface Invoice { id: string; invoice_number: string | null; contact_name: string | null; amount: number | null; currency: string | null; status: string | null; issue_date: string | null; due_date: string | null; paid_date: string | null; line_items: { name: string; qty: number; amount: number }[] | null }
interface Txn { ghl_transaction_id: string; contact_name: string | null; source_name: string | null; amount: number | null; currency: string | null; status: string | null; payment_method: string | null; created_at_ghl: string | null }
interface Coupon { _id: string; name: string; code: string; discountType: string; discountValue: number; status: string; usageCount?: number }
interface Sub { _id?: string; id?: string; contactName?: string; amount?: number; status?: string; [k: string]: unknown }
interface Data { totals: { paid: number; pending: number; overdue: number }; orders: Order[]; invoices: Invoice[]; transactions: Txn[]; subscriptions: Sub[]; coupons: Coupon[] }

const money = (n: number | null | undefined, cur = 'USD') => Number(n || 0).toLocaleString('en-US', { style: 'currency', currency: cur || 'USD' })
const fmtDate = (d: string | null | undefined) => (d ? new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—')

function Pill({ status }: { status: string | null | undefined }) {
  const s = (status || '').toLowerCase()
  const cls = ['paid', 'succeeded', 'success', 'completed', 'active'].includes(s) ? 'bg-green-100 text-green-700'
    : s === 'overdue' ? 'bg-red-100 text-red-700'
    : s.includes('partial') ? 'bg-blue-100 text-blue-700'
    : ['refunded', 'failed', 'void', 'draft', 'cancelled', 'expired', 'inactive'].includes(s) ? 'bg-gray-100 text-gray-600'
    : 'bg-amber-100 text-amber-700'
  return <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium capitalize ${cls}`}>{(status || '—').replace(/_/g, ' ')}</span>
}

const PRESETS = [
  { key: 'month', label: 'This month' }, { key: '30', label: 'Last 30 days' },
  { key: 'year', label: 'This year' }, { key: 'all', label: 'All time' },
]
function rangeFor(preset: string) {
  const now = new Date(); const iso = (d: Date) => d.toISOString().slice(0, 10)
  if (preset === 'month') return { start: iso(new Date(now.getFullYear(), now.getMonth(), 1)), end: iso(now) }
  if (preset === '30') { const s = new Date(now); s.setDate(s.getDate() - 30); return { start: iso(s), end: iso(now) } }
  if (preset === 'year') return { start: `${now.getFullYear()}-01-01`, end: iso(now) }
  return { start: null as string | null, end: null as string | null }
}

export function PaymentsClient() {
  const [data, setData] = useState<Data | null>(null)
  const [loading, setLoading] = useState(true)
  const [syncing, setSyncing] = useState(false)
  const [preset, setPreset] = useState('all')
  const [tab, setTab] = useState<'orders' | 'invoices' | 'transactions' | 'subscriptions' | 'coupons'>('orders')
  const [statusFilter, setStatusFilter] = useState('')
  const [search, setSearch] = useState('')
  const [newCoupon, setNewCoupon] = useState(false)
  const [newInvoice, setNewInvoice] = useState(false)

  const load = useCallback(async (p: string) => {
    const { start, end } = rangeFor(p)
    const qs = new URLSearchParams()
    if (start) qs.set('start', start); if (end) qs.set('end', end)
    const r = await fetch(`/api/payments?${qs}`)
    const d = await r.json()
    if (r.ok) setData(d); else toast.error(d.error || 'Could not load payments')
  }, [])

  const sync = useCallback(async (silent = false) => {
    setSyncing(true)
    try {
      const r = await fetch('/api/payments', { method: 'POST' })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || 'Sync failed')
      if (!silent) toast.success(`Synced ${d.orders || 0} order(s), ${d.invoices || 0} invoice(s), ${d.transactions || 0} payment(s)`)
      await load(preset)
    } catch (e: unknown) { if (!silent) toast.error((e as Error).message) } finally { setSyncing(false) }
  }, [load, preset])

  useEffect(() => { (async () => { await load(preset); setLoading(false); sync(true) })() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!loading) load(preset) }, [preset]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (data && tab === 'orders' && data.orders.length === 0 && data.invoices.length > 0) setTab('invoices') }, [data]) // eslint-disable-line react-hooks/exhaustive-deps

  const matchSearch = (name: string | null | undefined, extra?: string | null) =>
    !search || `${name || ''} ${extra || ''}`.toLowerCase().includes(search.toLowerCase())
  const matchStatus = (s: string | null | undefined) => !statusFilter || (s || '').toLowerCase() === statusFilter.toLowerCase()

  const orders = (data?.orders || []).filter((o) => matchSearch(o.contact_name, o.source_name) && (matchStatus(o.payment_status) || matchStatus(o.status)))
  const invoices = (data?.invoices || []).filter((i) => matchSearch(i.contact_name, i.invoice_number) && matchStatus(i.status))
  const transactions = (data?.transactions || []).filter((t) => matchSearch(t.contact_name, t.source_name) && matchStatus(t.status))

  const tabs = [
    { key: 'orders', label: 'Orders', icon: ShoppingBag, count: data?.orders.length || 0 },
    { key: 'invoices', label: 'Invoices', icon: Receipt, count: data?.invoices.length || 0 },
    { key: 'transactions', label: 'Payments', icon: CreditCard, count: data?.transactions.length || 0 },
    { key: 'subscriptions', label: 'Subscriptions', icon: Repeat, count: data?.subscriptions.length || 0 },
    { key: 'coupons', label: 'Coupons', icon: Ticket, count: data?.coupons.length || 0 },
  ] as const

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2"><CreditCard className="h-6 w-6 text-[#1D4ED8]" /> Payments</h1>
          <p className="text-sm text-gray-500 mt-0.5">Orders, invoices, payments, subscriptions &amp; coupons for this location.</p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => sync(false)} disabled={syncing}>
            <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} /> {syncing ? 'Syncing…' : 'Sync now'}
          </Button>
          <Button size="sm" className="bg-blue-600 text-white hover:bg-blue-700" onClick={() => setNewInvoice(true)}>
            <Plus className="h-4 w-4" /> New invoice
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Box label="Total Paid" value={money(data?.totals.paid ?? 0)} icon={CheckCircle2} tone="green" />
        <Box label="Pending" value={money(data?.totals.pending ?? 0)} icon={Clock} tone="amber" />
        <Box label="Overdue" value={money(data?.totals.overdue ?? 0)} icon={AlertTriangle} tone="red" />
      </div>

      {/* Filters row */}
      <div className="flex items-center gap-2 flex-wrap">
        {PRESETS.map((p) => (
          <button key={p.key} onClick={() => setPreset(p.key)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium border ${preset === p.key ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'}`}>{p.label}</button>
        ))}
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="rounded-lg border border-gray-200 px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500">
          <option value="">All statuses</option>
          {['paid', 'partially_paid', 'unpaid', 'pending', 'refunded', 'completed'].map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}
        </select>
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name…" className="rounded-lg border border-gray-200 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 flex-1 min-w-[140px]" />
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 border-b border-gray-200 overflow-x-auto">
        {tabs.map((t) => (
          <button key={t.key} onClick={() => setTab(t.key)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-sm font-medium border-b-2 -mb-px whitespace-nowrap ${tab === t.key ? 'border-[#1D4ED8] text-[#1D4ED8]' : 'border-transparent text-gray-500 hover:text-gray-800'}`}>
            <t.icon className="h-4 w-4" /> {t.label} <span className="text-xs text-gray-400">({t.count})</span>
          </button>
        ))}
      </div>

      {loading && !data ? <p className="text-sm text-gray-400">Loading…</p> : (
        <>
          {tab === 'orders' && (orders.length === 0 ? <Empty text="No orders in this period." /> : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {orders.map((o) => (
                <div key={o.ghl_order_id} className="rounded-xl border border-gray-200 bg-white p-4">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-semibold text-gray-900 flex items-center gap-1.5 min-w-0 truncate"><User className="h-3.5 w-3.5 text-gray-400 shrink-0" />{o.contact_name || 'Unknown'}</p>
                    <Pill status={o.payment_status || o.status} />
                  </div>
                  <p className="text-xl font-bold text-gray-900 mt-1.5">{money(o.amount, o.currency || 'USD')}</p>
                  <div className="mt-1 text-xs text-gray-500 space-y-0.5">
                    {o.source_name && <p className="truncate">{o.source_name}{o.total_products ? ` · ${o.total_products} item(s)` : ''}</p>}
                    {Number(o.discount) > 0 && <p className="text-green-600">Discount −{money(o.discount, o.currency || 'USD')}</p>}
                    <p className="text-gray-400">{fmtDate(o.created_at_ghl)}</p>
                  </div>
                </div>
              ))}
            </div>
          ))}

          {tab === 'invoices' && (invoices.length === 0 ? <Empty text="No invoices in this period." /> : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {invoices.map((i) => (
                <div key={i.id} className="rounded-xl border border-gray-200 bg-white p-4">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-mono text-gray-500 truncate">{i.invoice_number ? `#${i.invoice_number}` : 'Invoice'}</p>
                    <Pill status={i.status} />
                  </div>
                  <p className="text-sm font-semibold text-gray-900 mt-1 truncate">{i.contact_name || 'Unknown'}</p>
                  <p className="text-xl font-bold text-gray-900 mt-0.5">{money(i.amount, i.currency || 'USD')}</p>
                  <div className="mt-2 border-t border-gray-100 pt-2 text-xs text-gray-500 space-y-1">
                    <div className="flex justify-between"><span>Due on</span><span>{fmtDate(i.due_date)}</span></div>
                    {i.paid_date ? <div className="flex justify-between text-green-600"><span>Paid on</span><span>{fmtDate(i.paid_date)}</span></div>
                      : <div className="flex justify-between"><span>Created on</span><span>{fmtDate(i.issue_date)}</span></div>}
                  </div>
                </div>
              ))}
            </div>
          ))}

          {tab === 'transactions' && <ListTable rows={transactions.map((t) => ({
            key: t.ghl_transaction_id, a: t.contact_name || '—', b: money(t.amount, t.currency || 'USD'), c: t.payment_method || t.source_name || '—', status: t.status, d: fmtDate(t.created_at_ghl),
          }))} cols={['Customer', 'Amount', 'Method', 'Status', 'Date']} empty="No payments in this period." />}

          {tab === 'subscriptions' && <ListTable rows={(data?.subscriptions || []).map((s, idx) => ({
            key: s._id || s.id || String(idx), a: (s.contactName as string) || (s.entitySourceName as string) || 'Subscription', b: money(s.amount as number), c: (s.interval as string) || '—', status: s.status as string, d: fmtDate(s.createdAt as string),
          }))} cols={['Customer', 'Amount', 'Interval', 'Status', 'Started']} empty="No subscriptions for this location." />}

          {tab === 'coupons' && <Coupons coupons={data?.coupons || []} onNew={() => setNewCoupon(true)} onDeleted={() => sync(true)} />}
        </>
      )}

      {newCoupon && <NewCouponModal onClose={() => setNewCoupon(false)} onCreated={() => { setNewCoupon(false); sync(true) }} />}
      {newInvoice && <NewInvoiceModal onClose={() => setNewInvoice(false)} onCreated={() => { setNewInvoice(false); setTab('invoices'); sync(true) }} />}
    </div>
  )
}

function Box({ label, value, icon: Icon, tone }: { label: string; value: string; icon: typeof CheckCircle2; tone: 'green' | 'amber' | 'red' }) {
  const tones = { green: 'text-green-600 bg-green-50', amber: 'text-amber-600 bg-amber-50', red: 'text-red-600 bg-red-50' }
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-5 flex items-center justify-between">
      <div><p className="text-xs uppercase tracking-wide text-gray-400">{label}</p><p className="text-2xl font-bold text-gray-900 mt-1">{value}</p></div>
      <div className={`rounded-xl p-3 ${tones[tone]}`}><Icon className="h-6 w-6" /></div>
    </div>
  )
}

function ListTable({ rows, cols, empty }: { rows: { key: string; a: string; b: string; c: string; status: string | null | undefined; d: string }[]; cols: string[]; empty: string }) {
  if (rows.length === 0) return <Empty text={empty} />
  return (
    <div className="rounded-xl border border-gray-200 bg-white overflow-x-auto">
      <table className="w-full min-w-[520px] text-sm">
        <thead><tr className="bg-gray-50 text-left text-xs uppercase text-gray-500">{cols.map((c, i) => <th key={i} className="px-4 py-2.5">{c}</th>)}</tr></thead>
        <tbody className="divide-y divide-gray-50">
          {rows.map((r) => (
            <tr key={r.key} className="hover:bg-gray-50">
              <td className="px-4 py-2.5 font-medium text-gray-800">{r.a}</td>
              <td className="px-4 py-2.5">{r.b}</td>
              <td className="px-4 py-2.5 text-gray-600 capitalize">{r.c}</td>
              <td className="px-4 py-2.5"><Pill status={r.status} /></td>
              <td className="px-4 py-2.5 text-gray-500">{r.d}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Coupons({ coupons, onNew, onDeleted }: { coupons: Coupon[]; onNew: () => void; onDeleted: () => void }) {
  const [busy, setBusy] = useState<string | null>(null)
  async function del(c: Coupon) {
    if (!confirm(`Delete coupon ${c.code}?`)) return
    setBusy(c._id)
    try {
      const r = await fetch(`/api/payments/coupons?id=${encodeURIComponent(c._id)}`, { method: 'DELETE' })
      if (!r.ok) throw new Error((await r.json()).error || 'Delete failed')
      toast.success('Coupon deleted'); onDeleted()
    } catch (e: unknown) { toast.error((e as Error).message) } finally { setBusy(null) }
  }
  return (
    <div className="space-y-3">
      <div className="flex justify-end"><Button size="sm" onClick={onNew}><Plus className="h-4 w-4" /> New coupon</Button></div>
      {coupons.length === 0 ? <Empty text="No coupons for this location." /> : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {coupons.map((c) => (
            <div key={c._id} className="rounded-xl border border-gray-200 bg-white p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-gray-900 truncate">{c.name}</p>
                  <p className="text-xs font-mono text-gray-500">{c.code}</p>
                </div>
                <Pill status={c.status} />
              </div>
              <p className="text-lg font-bold text-gray-900 mt-1.5">{c.discountType === 'percentage' ? `${c.discountValue}% off` : `${money(c.discountValue)} off`}</p>
              <div className="mt-2 flex items-center justify-between">
                <span className="text-xs text-gray-400">Used {c.usageCount ?? 0}×</span>
                <button onClick={() => del(c)} disabled={busy === c._id} className="text-gray-400 hover:text-red-600 p-1 disabled:opacity-50"><Trash2 className="h-4 w-4" /></button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function NewCouponModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [form, setForm] = useState({ name: '', code: '', discountType: 'percentage', discountValue: '', startDate: new Date().toISOString().slice(0, 10) })
  const [saving, setSaving] = useState(false)
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setSaving(true)
    try {
      const r = await fetch('/api/payments/coupons', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...form, discountValue: Number(form.discountValue) }) })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || 'Create failed')
      toast.success('Coupon created'); onCreated()
    } catch (e: unknown) { toast.error((e as Error).message) } finally { setSaving(false) }
  }
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div className="w-full max-w-md rounded-2xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-gray-100 p-5"><h2 className="text-lg font-semibold">New Coupon</h2><button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X className="h-5 w-5" /></button></div>
        <form onSubmit={submit} className="p-5 space-y-3">
          <div><label className="block text-xs font-medium text-gray-500 mb-1">Name</label><input required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" /></div>
          <div><label className="block text-xs font-medium text-gray-500 mb-1">Code</label><input required value={form.code} onChange={(e) => setForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))} className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="block text-xs font-medium text-gray-500 mb-1">Type</label><select value={form.discountType} onChange={(e) => setForm((f) => ({ ...f, discountType: e.target.value }))} className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"><option value="percentage">Percentage</option><option value="amount">Fixed amount</option></select></div>
            <div><label className="block text-xs font-medium text-gray-500 mb-1">Value</label><input required type="number" min="0" value={form.discountValue} onChange={(e) => setForm((f) => ({ ...f, discountValue: e.target.value }))} className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" /></div>
          </div>
          <div><label className="block text-xs font-medium text-gray-500 mb-1">Start date</label><input type="date" value={form.startDate} onChange={(e) => setForm((f) => ({ ...f, startDate: e.target.value }))} className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" /></div>
          <div className="flex gap-3 pt-1"><Button type="button" variant="outline" onClick={onClose} className="flex-1">Cancel</Button><Button type="submit" disabled={saving} className="flex-1">{saving ? 'Creating…' : 'Create'}</Button></div>
        </form>
      </div>
    </div>
  )
}

function Empty({ text }: { text: string }) { return <p className="rounded-xl border border-gray-200 bg-white px-4 py-10 text-center text-sm text-gray-400">{text}</p> }
