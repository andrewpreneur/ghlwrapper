'use client'
import { useState, useEffect, useCallback } from 'react'
import { Button } from '@/components/ui/button'
import { RefreshCw, Users, CalendarCheck, DollarSign, Download } from 'lucide-react'
import { toast } from 'sonner'

interface VisitsRow { month: string; total: number; attended: number }
interface RevenueRow { month: string; revenue: number; payment_count: number }
interface NewContactsRow { month: string; count: number }
interface CalendarRow { calendar_name: string; count: number }
interface ReportData {
  range: { from: string; to: string }
  scoped: boolean
  summary: {
    visits: number
    visitsAttended: number
    revenue: number
    paymentCount: number
    newContacts: number
  }
  visits: VisitsRow[]
  revenue: RevenueRow[]
  newContacts: NewContactsRow[]
  appointmentsByCalendar: CalendarRow[]
}

const money = (n: number) => `$${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const daysAgo = (n: number) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10)
const today = () => new Date().toISOString().slice(0, 10)

export function ReportsClient() {
  const [from, setFrom] = useState(daysAgo(29))
  const [to, setTo] = useState(today())
  const [data, setData] = useState<ReportData | null>(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const r = await fetch(`/api/reports?from=${from}&to=${to}`)
      const d = await r.json()
      if (d.error) throw new Error(d.error)
      setData(d)
    } catch (e) {
      toast.error((e as Error).message || 'Could not load reports')
    } finally {
      setLoading(false)
    }
  }, [from, to])

  useEffect(() => { load() }, [load])

  function preset(days: number) { setFrom(daysAgo(days - 1)); setTo(today()) }

  function exportCsv() {
    if (!data) return
    const rows: string[][] = []
    rows.push(['Visits by month'])
    rows.push(['Month', 'Booked', 'Attended'])
    for (const v of data.visits) rows.push([v.month, String(v.total), String(v.attended)])
    rows.push([])
    rows.push(['Revenue by month'])
    rows.push(['Month', 'Revenue', 'Payments'])
    for (const r of data.revenue) rows.push([r.month, r.revenue.toFixed(2), String(r.payment_count)])
    rows.push([])
    rows.push(['New contacts by month'])
    rows.push(['Month', 'New contacts'])
    for (const c of data.newContacts) rows.push([c.month, String(c.count)])
    rows.push([])
    rows.push(['Appointments by calendar'])
    rows.push(['Calendar', 'Appointments'])
    for (const c of data.appointmentsByCalendar) rows.push([c.calendar_name, String(c.count)])
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    const a = document.createElement('a')
    a.href = url; a.download = `reports_${from}_to_${to}.csv`; a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="p-6 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Reports</h1>
          <p className="text-sm text-gray-500">
            Visits, revenue, and new contacts over the period
            {data?.scoped ? ' · this location' : ' · all locations'}.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">From</label>
            <input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">To</label>
            <input type="date" value={to} min={from} max={today()} onChange={(e) => setTo(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
          </div>
          <div className="flex gap-1">
            {[7, 30, 90].map((d) => (
              <button key={d} onClick={() => preset(d)} className="rounded-lg border border-gray-200 px-2.5 py-2 text-xs font-medium text-gray-600 hover:bg-gray-50">{d}d</button>
            ))}
          </div>
          <Button size="sm" variant="outline" onClick={load} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </Button>
          <Button size="sm" variant="outline" onClick={exportCsv} disabled={!data}>
            <Download className="h-4 w-4" /> Export CSV
          </Button>
        </div>
      </div>

      {/* Summary tiles */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
        <Tile icon={<CalendarCheck className="h-5 w-5 text-[#0a0a0a]" />} label="Visits" value={String(data?.summary.visits ?? '—')} sub={`${data?.summary.visitsAttended ?? 0} attended`} />
        <Tile icon={<DollarSign className="h-5 w-5 text-[#0a0a0a]" />} label="Revenue" value={data ? money(data.summary.revenue) : '—'} sub={`${data?.summary.paymentCount ?? 0} payments`} />
        <Tile icon={<Users className="h-5 w-5 text-[#0a0a0a]" />} label="New Contacts" value={String(data?.summary.newContacts ?? '—')} sub="added in period" />
      </div>

      {/* Visits by month */}
      <Section title="Visits by month">
        {data && data.visits.length === 0 ? <Empty /> : (
          <SimpleTable
            headers={['Month', 'Booked', 'Attended']}
            rows={(data?.visits || []).map((v) => [v.month, String(v.total), String(v.attended)])}
          />
        )}
      </Section>

      {/* Revenue by month */}
      <Section title="Revenue by month">
        {data && data.revenue.length === 0 ? <Empty /> : (
          <SimpleTable
            headers={['Month', 'Revenue', 'Payments']}
            rows={(data?.revenue || []).map((r) => [r.month, money(r.revenue), String(r.payment_count)])}
          />
        )}
      </Section>

      {/* New contacts by month */}
      <Section title="New contacts by month">
        {data && data.newContacts.length === 0 ? <Empty /> : (
          <SimpleTable
            headers={['Month', 'New contacts']}
            rows={(data?.newContacts || []).map((c) => [c.month, String(c.count)])}
          />
        )}
      </Section>

      {/* Appointments by calendar */}
      <Section title="Appointments by calendar">
        {data && data.appointmentsByCalendar.length === 0 ? <Empty /> : (
          <div className="space-y-2">
            {(data?.appointmentsByCalendar || []).map((c) => {
              const max = Math.max(1, ...(data?.appointmentsByCalendar.map((x) => x.count) || [1]))
              return (
                <div key={c.calendar_name} className="flex items-center gap-3">
                  <div className="w-48 shrink-0 text-sm text-gray-700 truncate" title={c.calendar_name}>{c.calendar_name}</div>
                  <div className="flex-1 bg-gray-100 rounded-full h-5 overflow-hidden">
                    <div className="h-5 rounded-full bg-[#171717]" style={{ width: `${(c.count / max) * 100}%` }} />
                  </div>
                  <div className="w-16 shrink-0 text-right text-sm tabular-nums text-gray-600">{c.count}</div>
                </div>
              )
            })}
          </div>
        )}
      </Section>
    </div>
  )
}

function SimpleTable({ headers, rows }: { headers: string[]; rows: string[][] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full">
        <thead>
          <tr className="border-b border-gray-100 text-left text-xs font-semibold uppercase text-gray-500">
            {headers.map((h) => <th key={h} className="px-3 py-2">{h}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-50">
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j} className={`px-3 py-2 text-sm ${j === 0 ? 'font-medium text-gray-900' : 'tabular-nums text-gray-600'}`}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Tile({ icon, label, value, sub }: { icon: React.ReactNode; label: string; value: string; sub: string }) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4">
      <div className="flex items-center gap-2 text-sm text-gray-500">{icon}{label}</div>
      <p className="mt-1 text-2xl font-bold text-gray-900">{value}</p>
      <p className="text-xs text-gray-400">{sub}</p>
    </div>
  )
}

function Section({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-5">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-gray-900">{title}</h2>
        {action}
      </div>
      {children}
    </div>
  )
}

function Empty() {
  return <p className="py-6 text-center text-sm text-gray-400">No data for this period.</p>
}
