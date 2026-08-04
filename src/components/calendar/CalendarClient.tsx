'use client'
import { useState, useEffect, useRef } from 'react'
import { GHLAppointment, Contact } from '@/types'
import { formatPhone } from '@/lib/utils'
import { ChevronLeft, ChevronRight, Calendar, CheckCircle, Plus, X, Search, UserPlus, Star, ChevronDown, MessageCircle, Stethoscope } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { NewContactModal } from '@/components/contacts/NewContactModal'
import { crmContactUrl } from '@/lib/crm/contactUrl'
import { format, addDays, subDays, addWeeks, subWeeks, startOfWeek, endOfWeek, isSameDay, parseISO, addMonths, subMonths, startOfMonth, endOfMonth, eachDayOfInterval } from 'date-fns'
import { toast } from 'sonner'
import Link from 'next/link'

type ViewMode = 'day' | 'week' | 'month'

interface CalendarClientProps {
  appointments: (GHLAppointment & {
    contacts: { id: string; first_name: string; last_name: string; email: string; primary_phone: string } | null
    provider_display?: string | null
    provider_user_id?: string | null
  })[]
  crmLocationId?: string | null
}

interface StaffUser { id: string; name: string; email: string | null }

// A provider string that is all-alphanumeric and long is a raw GHL user id, not
// a name — don't surface it.
function cleanProvider(name?: string | null): string | null {
  if (!name) return null
  if (/^[A-Za-z0-9]{15,}$/.test(name)) return null
  return name
}

// Deterministic event color: hash the service name (or calendar id) into a
// fixed palette so events keep their visual variety without a hardcoded
// service list.
const EVENT_COLORS = ['#171717', '#6366F1', '#10B981', '#F97316', '#EF4444', '#8B5CF6', '#06B6D4', '#F59E0B', '#84CC16', '#EC4899', '#0EA5E9', '#A855F7']

function getEventColor(key: string | null): string {
  if (!key) return '#6B7280'
  let hash = 0
  for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) | 0
  return EVENT_COLORS[Math.abs(hash) % EVENT_COLORS.length]
}

interface GHLCalendar {
  id: string
  name: string
  calendarType?: string
}

interface ContactResult {
  id: string
  first_name: string
  last_name: string
  email: string | null
  primary_phone: string | null
  ghl_contact_id: string | null
}

export function CalendarClient({ appointments: initial, crmLocationId }: CalendarClientProps) {
  const [appointments, setAppointments] = useState(initial)
  // When the SSR data changes (e.g. after the background auto-sync calls
  // router.refresh()), adopt the fresh appointment list so new/updated CRM
  // appointments appear without a manual reload.
  useEffect(() => { setAppointments(initial) }, [initial])
  const [currentDate, setCurrentDate] = useState(new Date())
  const [view, setView] = useState<ViewMode>('day')
  const [selectedAppt, setSelectedAppt] = useState<(typeof initial)[0] | null>(null)
  const apptDetailRef = useRef<HTMLDivElement>(null)
  const [checkingIn, setCheckingIn] = useState<string | null>(null)
  const [showBooking, setShowBooking] = useState(false)
  const [staff, setStaff] = useState<StaffUser[]>([])
  const [busyAppt, setBusyAppt] = useState<string | null>(null)
  // Newly-synced appointments to walk the user through (month view + arrows).
  const [synced, setSynced] = useState<{ list: typeof initial; idx: number } | null>(null)
  // A single appointment to visually highlight (e.g. just after booking).
  const [highlightId, setHighlightId] = useState<string | null>(null)

  // Jump the calendar to an appointment's day and highlight it. `select` also
  // opens its detail panel.
  function focusAppointment(appt: (typeof initial)[0], select = false) {
    setSynced(null)
    setView('day')
    setCurrentDate(parseISO(appt.appointment_date))
    setHighlightId(appt.id)
    if (select) setSelectedAppt(appt)
    // Clear the highlight after it has had a chance to be seen.
    setTimeout(() => setHighlightId((cur) => (cur === appt.id ? null : cur)), 6000)
  }

  // Load the staff directory (GHL users) for the reassign dropdown.
  useEffect(() => {
    fetch('/api/appointments/staff')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d?.staff) setStaff(d.staff) })
      .catch(() => {})
  }, [])

  // Reassign an appointment's provider via the CRM.
  async function reassignAppt(appt: (typeof initial)[0], userId: string) {
    setBusyAppt(appt.id)
    try {
      const res = await fetch(`/api/appointments/${appt.id}/assign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ assignedUserId: userId }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Reassign failed')
      const patch = { provider_user_id: userId, provider_display: data.provider_name, provider_name: data.provider_name }
      setAppointments((prev) => prev.map((a) => (a.id === appt.id ? { ...a, ...patch } : a)))
      setSelectedAppt((s) => (s && s.id === appt.id ? { ...s, ...patch } : s))
      toast.success(`Reassigned to ${data.provider_name || 'provider'}`)
    } catch (e: unknown) {
      toast.error((e as Error).message || 'Reassign failed')
    } finally {
      setBusyAppt(null)
    }
  }

  // Mark an appointment as a no-show (local + CRM).
  async function markNoShow(appt: (typeof initial)[0]) {
    setBusyAppt(appt.id)
    try {
      const res = await fetch('/api/appointments/noshow', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ appointmentId: appt.id, ghlEventId: appt.ghl_event_id }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to mark no-show')
      setAppointments((prev) => prev.map((a) => (a.id === appt.id ? ({ ...a, status: 'noshow', arrival_status: 'no-show' } as typeof a) : a)))
      setSelectedAppt((s) => (s && s.id === appt.id ? ({ ...s, status: 'noshow', arrival_status: 'no-show' } as typeof s) : s))
      toast.success('Marked as no-show')
    } catch (e: unknown) {
      toast.error((e as Error).message || 'Failed to mark no-show')
    } finally {
      setBusyAppt(null)
    }
  }

  // Apply the saved default view on load.
  useEffect(() => {
    const v = typeof window !== 'undefined' ? localStorage.getItem('ss_calendar_view') : null
    if (v === 'day' || v === 'week' || v === 'month') setView(v)
  }, [])

  function saveDefaultView() {
    try { localStorage.setItem('ss_calendar_view', view) } catch { /* ignore */ }
    toast.success(`Default calendar view set to ${view}`)
  }

  function stepSynced(dir: -1 | 1) {
    setSynced((s) => {
      if (!s) return s
      const idx = Math.max(0, Math.min(s.list.length - 1, s.idx + dir))
      setCurrentDate(parseISO(s.list[idx].appointment_date))
      return { ...s, idx }
    })
  }

  const highlightIds = synced ? new Set(synced.list.map((a) => a.id)) : null
  const focusDate = synced ? synced.list[synced.idx]?.appointment_date ?? null : null

  const [showQuick, setShowQuick] = useState(false)
  function goTo(v: ViewMode, date: Date) { setView(v); setCurrentDate(date); setSynced(null); setShowQuick(false) }
  const quickViews: { label: string; run: () => void }[] = [
    { label: 'Today', run: () => goTo('day', new Date()) },
    { label: 'This week', run: () => goTo('week', new Date()) },
    { label: 'Last week', run: () => goTo('week', subWeeks(new Date(), 1)) },
    { label: 'Last 2 weeks', run: () => goTo('week', subWeeks(new Date(), 2)) },
    { label: 'This month', run: () => goTo('month', new Date()) },
    { label: 'Last month', run: () => goTo('month', subMonths(new Date(), 1)) },
    { label: 'Last quarter', run: () => goTo('month', subMonths(new Date(), 3)) },
  ]

  const navigate = (direction: 'prev' | 'next') => {
    if (view === 'day') setCurrentDate(direction === 'prev' ? subDays(currentDate, 1) : addDays(currentDate, 1))
    else if (view === 'week') setCurrentDate(direction === 'prev' ? subWeeks(currentDate, 1) : addWeeks(currentDate, 1))
    else setCurrentDate(direction === 'prev' ? subMonths(currentDate, 1) : addMonths(currentDate, 1))
  }

  const getTitle = () => {
    if (view === 'day') return format(currentDate, 'EEEE, MMMM d, yyyy')
    if (view === 'week') {
      const start = startOfWeek(currentDate, { weekStartsOn: 1 })
      const end = endOfWeek(currentDate, { weekStartsOn: 1 })
      return `${format(start, 'MMM d')} – ${format(end, 'MMM d, yyyy')}`
    }
    return format(currentDate, 'MMMM yyyy')
  }

  const getDayAppointments = (date: Date) =>
    appointments.filter((a) => isSameDay(parseISO(a.appointment_date), date))

  // On mobile the appointment-detail panel stacks below the calendar, so scroll
  // it into view when an appointment is opened. Deferred so the panel is painted
  // before we scroll.
  useEffect(() => {
    if (!selectedAppt) return
    if (typeof window === 'undefined' || window.innerWidth >= 1024) return
    const t = setTimeout(() => {
      apptDetailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 80)
    return () => clearTimeout(t)
  }, [selectedAppt?.id])

  async function markCheckedIn(apptId: string, ghlEventId: string) {
    setCheckingIn(apptId)
    try {
      const res = await fetch('/api/appointments/checkin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ appointmentId: apptId, ghlEventId }),
      })
      const data = await res.json()
      if (data.error) throw new Error(data.error)
      setAppointments((prev) =>
        prev.map((a) => a.id === apptId ? { ...a, arrival_status: 'checked-in', status: 'confirmed' } : a)
      )
      if (selectedAppt?.id === apptId) {
        setSelectedAppt((prev) => prev ? { ...prev, arrival_status: 'checked-in' } : null)
      }
      toast.success('Contact checked in')
    } catch (e: unknown) {
      toast.error((e as Error).message || 'Check-in failed')
    } finally {
      setCheckingIn(null)
    }
  }

  function handleBooked(newAppt: CalendarClientProps['appointments'][0]) {
    setAppointments((prev) => {
      const exists = prev.find((a) => a.id === newAppt.id)
      return exists ? prev.map((a) => a.id === newAppt.id ? newAppt : a) : [newAppt, ...prev]
    })
    setShowBooking(false)
    // Jump straight to the appointment's day so it's visible immediately.
    focusAppointment(newAppt, false)
    const when = (() => {
      try {
        const d = format(parseISO(newAppt.appointment_date), 'EEE MMM d')
        const t = newAppt.appointment_time ? format(parseISO(`2000-01-01T${newAppt.appointment_time}`), 'h:mm a') : ''
        return t ? `${d} at ${t}` : d
      } catch { return newAppt.appointment_date }
    })()
    toast.success(`Appointment booked — ${when}`, {
      action: {
        label: 'View Appointment',
        onClick: () => focusAppointment(newAppt, true),
      },
    })
  }

  const todayAppts = getDayAppointments(currentDate)
  const todayCount = todayAppts.length
  const checkedIn = todayAppts.filter((a) => a.arrival_status === 'checked-in').length

  return (
    <div className="flex h-full flex-col">
      {/* Toolbar */}
      <div className="border-b border-gray-200 bg-white px-4 sm:px-6 py-4">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center flex-wrap gap-2 sm:gap-3">
            <div className="flex rounded-lg border border-gray-300 overflow-hidden">
              {(['day', 'week', 'month'] as ViewMode[]).map((v) => (
                <button
                  key={v}
                  onClick={() => setView(v)}
                  className={`px-4 py-2 text-sm font-medium capitalize ${
                    view === v ? 'bg-gray-900 text-white' : 'bg-white text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  {v}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1">
              <button onClick={() => navigate('prev')} className="p-2 rounded-lg hover:bg-gray-100">
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button onClick={() => setCurrentDate(new Date())} className="px-3 py-1.5 text-sm font-medium bg-gray-100 rounded-lg hover:bg-gray-200">
                Today
              </button>
              <button onClick={() => navigate('next')} className="p-2 rounded-lg hover:bg-gray-100">
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            {/* Pick a specific date */}
            <label className="relative flex items-center gap-1.5 rounded-lg border border-gray-300 px-2.5 py-1.5 text-sm text-gray-600 hover:bg-gray-50 cursor-pointer" title="Jump to a date">
              <Calendar className="h-4 w-4 text-gray-500" />
              <input
                type="date"
                value={format(currentDate, 'yyyy-MM-dd')}
                onChange={(e) => { if (e.target.value) { setCurrentDate(parseISO(e.target.value)); setSynced(null) } }}
                className="w-[7.5rem] bg-transparent outline-none"
              />
            </label>

            {/* Quick views */}
            <div className="relative">
              <button
                onClick={() => setShowQuick((v) => !v)}
                className="flex items-center gap-1 rounded-lg border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                Quick views <ChevronDown className="h-3.5 w-3.5 text-gray-400" />
              </button>
              {showQuick && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setShowQuick(false)} />
                  <div className="absolute left-0 top-full z-20 mt-1 w-44 rounded-lg border border-gray-200 bg-white py-1 shadow-lg">
                    {quickViews.map((q) => (
                      <button key={q.label} onClick={q.run} className="block w-full px-3 py-1.5 text-left text-sm text-gray-700 hover:bg-gray-50">
                        {q.label}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>

            <h2 className="text-lg font-semibold text-gray-900">{getTitle()}</h2>
            <button
              onClick={saveDefaultView}
              title={`Make ${view} the default view`}
              className="inline-flex items-center gap-1 rounded-lg border border-gray-200 px-2.5 py-1.5 text-xs font-medium text-gray-500 hover:bg-gray-50"
            >
              <Star className="h-3.5 w-3.5" /> Set default
            </button>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" onClick={() => setShowBooking(true)}>
              <Plus className="h-4 w-4" />
              Book Appointment
            </Button>
          </div>
        </div>
      </div>

      {/* Synced-appointments walkthrough banner */}
      {synced && synced.list[synced.idx] && (
        <div className="flex items-center justify-between flex-wrap gap-3 border-b border-gray-200 bg-gray-100 px-4 sm:px-6 py-2">
          <p className="text-sm text-gray-900 min-w-0">
            <span className="font-semibold">Synced from CRM</span> — viewing{' '}
            <span className="font-semibold">{synced.idx + 1}</span> of {synced.list.length}:{' '}
            {synced.list[synced.idx].contacts?.first_name || 'Appointment'}{' '}
            {synced.list[synced.idx].treatment_type ? `· ${synced.list[synced.idx].treatment_type} ` : ''}
            on <span className="font-medium">{format(parseISO(synced.list[synced.idx].appointment_date), 'EEE, MMM d')}</span>
            {synced.list[synced.idx].appointment_time ? ` at ${synced.list[synced.idx].appointment_time?.slice(0, 5)}` : ''}
          </p>
          <div className="flex items-center gap-1">
            <button onClick={() => stepSynced(-1)} disabled={synced.idx === 0} className="rounded p-1 hover:bg-gray-200 disabled:opacity-30" title="Previous">
              <ChevronLeft className="h-4 w-4 text-gray-900" />
            </button>
            <button onClick={() => stepSynced(1)} disabled={synced.idx === synced.list.length - 1} className="rounded p-1 hover:bg-gray-200 disabled:opacity-30" title="Next">
              <ChevronRight className="h-4 w-4 text-gray-900" />
            </button>
            <button onClick={() => setSynced(null)} className="ml-2 text-xs font-medium text-gray-900 hover:underline">Done</button>
          </div>
        </div>
      )}

      <div className="flex flex-col lg:flex-row flex-1 overflow-y-auto lg:overflow-hidden">
        {/* Calendar Body */}
        <div className="flex-1 min-w-0 lg:overflow-y-auto p-3 sm:p-4">
          {view === 'day' && (
            <DayView
              date={currentDate}
              appointments={getDayAppointments(currentDate)}
              onSelect={setSelectedAppt}
              onCheckIn={markCheckedIn}
              checkingIn={checkingIn}
              crmLocationId={crmLocationId}
              highlightId={highlightId}
            />
          )}
          {view === 'week' && (
            <WeekView
              currentDate={currentDate}
              appointments={appointments}
              onDayClick={(d) => { setCurrentDate(d); setView('day') }}
              onSelect={setSelectedAppt}
            />
          )}
          {view === 'month' && (
            <MonthView
              currentDate={currentDate}
              appointments={appointments}
              onDayClick={(d) => { setCurrentDate(d); setView('day') }}
              highlightIds={highlightIds}
              focusDate={focusDate}
            />
          )}
        </div>

        {/* Sidebar */}
        {view === 'day' && (
          <div className="w-full lg:w-72 shrink-0 border-t lg:border-t-0 lg:border-l border-gray-200 bg-white p-4 lg:overflow-y-auto">
            <div className="space-y-3 mb-6">
              <div className="text-sm font-semibold text-gray-700">Today&apos;s Stats</div>
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-lg bg-gray-100 p-3 text-center">
                  <div className="text-2xl font-bold text-gray-900">{todayCount}</div>
                  <div className="text-xs text-gray-500">Appointments</div>
                </div>
                <div className="rounded-lg bg-green-50 p-3 text-center">
                  <div className="text-2xl font-bold text-green-600">{checkedIn}</div>
                  <div className="text-xs text-gray-500">Checked In</div>
                </div>
              </div>
            </div>

            {selectedAppt && (
              <div ref={apptDetailRef} className="scroll-mt-4">
                <AppointmentDetail
                  appointment={selectedAppt}
                  onClose={() => setSelectedAppt(null)}
                  onCheckIn={markCheckedIn}
                  checkingIn={checkingIn}
                  crmLocationId={crmLocationId}
                  staff={staff}
                  onReassign={reassignAppt}
                  onNoShow={markNoShow}
                  busy={busyAppt === selectedAppt.id}
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Week/Month view: open the appointment detail in a modal so it can be
          viewed, checked in, reassigned, etc. without switching to day view. */}
      {selectedAppt && view !== 'day' && (
        <div
          className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-black/40 p-4 overflow-y-auto"
          onClick={() => setSelectedAppt(null)}
        >
          <div className="w-full max-w-md my-8 bg-white rounded-xl shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <AppointmentDetail
              appointment={selectedAppt}
              onClose={() => setSelectedAppt(null)}
              onCheckIn={markCheckedIn}
              checkingIn={checkingIn}
              crmLocationId={crmLocationId}
              staff={staff}
              onReassign={reassignAppt}
              onNoShow={markNoShow}
              busy={busyAppt === selectedAppt.id}
            />
          </div>
        </div>
      )}

      {showBooking && (
        <BookingModal
          onClose={() => setShowBooking(false)}
          onBooked={handleBooked}
          defaultDate={currentDate}
        />
      )}
    </div>
  )
}

// ── Booking Modal ──────────────────────────────────────────────────────────

function BookingModal({
  onClose,
  onBooked,
  defaultDate,
}: {
  onClose: () => void
  onBooked: (appt: CalendarClientProps['appointments'][0]) => void
  defaultDate: Date
}) {
  const [calendars, setCalendars] = useState<GHLCalendar[]>([])
  const [calendarError, setCalendarError] = useState<string | null>(null)
  const [loadingCalendars, setLoadingCalendars] = useState(true)
  const [contactQuery, setContactQuery] = useState('')
  const [contactResults, setContactResults] = useState<ContactResult[]>([])
  const [selectedContact, setSelectedContact] = useState<ContactResult | null>(null)
  const [showContactDropdown, setShowContactDropdown] = useState(false)
  const [loadingContacts, setLoadingContacts] = useState(false)
  const [showNewContact, setShowNewContact] = useState(false)
  const [calendarId, setCalendarId] = useState('')
  const [date, setDate] = useState(format(defaultDate, 'yyyy-MM-dd'))
  const [duration, setDuration] = useState(30)
  const [title, setTitle] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const searchRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Real availability from the CRM (GHL free-slots), keyed by YYYY-MM-DD → ISO slots.
  const [slotsByDate, setSlotsByDate] = useState<Record<string, string[]>>({})
  const [slotsLoading, setSlotsLoading] = useState(false)
  const [slotsError, setSlotsError] = useState<string | null>(null)
  const [selectedSlot, setSelectedSlot] = useState<string>('') // ISO datetime with tz offset

  useEffect(() => {
    fetch('/api/appointments/calendars')
      .then((r) => r.json())
      .then((d) => {
        if (d.error) { setCalendarError(d.error); return }
        setCalendars(d.calendars || [])
        if (d.calendars?.length > 0) setCalendarId(d.calendars[0].id)
        else setCalendarError('No calendars found in your CRM. Make sure at least one calendar is configured.')
      })
      .catch((e) => setCalendarError(e.message || 'Could not load calendars'))
      .finally(() => setLoadingCalendars(false))
  }, [])

  // Pull real availability whenever the calendar changes.
  useEffect(() => {
    if (!calendarId) return
    setSlotsLoading(true); setSlotsError(null); setSelectedSlot('')
    fetch(`/api/appointments/free-slots?calendarId=${encodeURIComponent(calendarId)}&days=30`)
      .then((r) => r.json())
      .then((d) => {
        if (d.error) { setSlotsError(d.error); setSlotsByDate({}); return }
        const byDate: Record<string, string[]> = {}
        for (const [k, v] of Object.entries((d.byDate || {}) as Record<string, unknown>)) {
          if (/^\d{4}-\d{2}-\d{2}$/.test(k) && v && Array.isArray((v as { slots?: string[] }).slots)) {
            byDate[k] = (v as { slots: string[] }).slots
          }
        }
        setSlotsByDate(byDate)
        // Default to the first date that actually has availability.
        const firstDay = Object.keys(byDate).sort().find((day) => byDate[day].length > 0)
        if (firstDay) setDate(firstDay)
      })
      .catch((e) => setSlotsError(e.message || 'Could not load availability'))
      .finally(() => setSlotsLoading(false))
  }, [calendarId])

  const availableDates = Object.keys(slotsByDate).filter((d) => slotsByDate[d].length > 0).sort()
  const daySlots = slotsByDate[date] || []

  // Load contacts for the dropdown. Empty query returns the full (recent) list,
  // so focusing the field shows everyone without having to type first.
  async function loadContacts(q: string) {
    setLoadingContacts(true)
    try {
      const url = q.trim() ? `/api/contacts?search=${encodeURIComponent(q)}` : '/api/contacts'
      const r = await fetch(url)
      const d = await r.json()
      setContactResults(d.contacts || [])
    } catch { /* ignore */ } finally {
      setLoadingContacts(false)
    }
  }

  useEffect(() => {
    if (searchRef.current) clearTimeout(searchRef.current)
    searchRef.current = setTimeout(() => { loadContacts(contactQuery) }, 250)
    return () => { if (searchRef.current) clearTimeout(searchRef.current) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contactQuery])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!selectedContact) { toast.error('Select a contact'); return }
    if (!calendarId) { toast.error('Select a calendar'); return }
    if (!selectedSlot) { toast.error('Pick an available time slot'); return }
    setSubmitting(true)
    try {
      // selectedSlot is a full ISO datetime WITH the calendar's tz offset straight
      // from the CRM's available slots (e.g. 2026-08-20T10:00:00-07:00). Send it
      // as-is — converting to UTC here is what shifted 10am → 5pm on the calendar.
      const startTime = selectedSlot
      const res = await fetch('/api/appointments/book', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contactId: selectedContact.id,
          calendarId,
          startTime,
          durationMinutes: duration,
          title: title || undefined,
        }),
      })
      const data = await res.json()
      if (data.error) throw new Error(data.error)
      onBooked(data.appointment as CalendarClientProps['appointments'][0])
    } catch (err: unknown) {
      toast.error((err as Error).message || 'Booking failed')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
          <h2 className="text-lg font-semibold text-gray-900">Book Appointment</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600">
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={submit} className="p-6 space-y-4">
          {/* Contact search */}
          <div className="relative">
            <label className="block text-sm font-medium text-gray-700 mb-1">Contact</label>
            {selectedContact ? (
              <div className="flex items-center justify-between rounded-lg border border-gray-300 px-3 py-2.5 bg-gray-100">
                <div>
                  <p className="text-sm font-medium text-gray-900">{selectedContact.first_name} {selectedContact.last_name}</p>
                  {selectedContact.email && <p className="text-xs text-gray-500">{selectedContact.email}</p>}
                  {!selectedContact.ghl_contact_id && (
                    <p className="text-xs text-amber-600 mt-0.5">No CRM contact — sync contact first</p>
                  )}
                </div>
                <button type="button" onClick={() => { setSelectedContact(null); setContactQuery('') }} className="text-gray-400 hover:text-gray-600">
                  <X className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                  <input
                    type="text"
                    value={contactQuery}
                    onChange={(e) => setContactQuery(e.target.value)}
                    onFocus={() => { setShowContactDropdown(true); if (contactResults.length === 0) loadContacts(contactQuery) }}
                    onBlur={() => { setTimeout(() => setShowContactDropdown(false), 150) }}
                    placeholder="Search or click to see all contacts…"
                    className="w-full pl-9 pr-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-gray-900"
                  />
                  {showContactDropdown && contactResults.length > 0 && (
                    <div className="absolute z-10 mt-1 w-full bg-white border border-gray-200 rounded-lg shadow-lg max-h-56 overflow-y-auto">
                      {contactResults.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => { setSelectedContact(p); setContactQuery(''); setShowContactDropdown(false) }}
                          className="w-full text-left px-3 py-2 hover:bg-gray-50 flex items-center justify-between"
                        >
                          <div>
                            <p className="text-sm font-medium text-gray-900">{p.first_name} {p.last_name}</p>
                            {p.email && <p className="text-xs text-gray-500">{p.email}</p>}
                          </div>
                          {!p.ghl_contact_id && <span className="text-xs text-amber-500">No CRM</span>}
                        </button>
                      ))}
                    </div>
                  )}
                  {showContactDropdown && !loadingContacts && contactResults.length === 0 && (
                    <div className="absolute z-10 mt-1 w-full bg-white border border-gray-200 rounded-lg shadow-lg px-3 py-2 text-sm text-gray-500">
                      {contactQuery ? 'No contacts found' : 'No contacts yet — add one'}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setShowNewContact(true)}
                  className="shrink-0 inline-flex items-center gap-1.5 rounded-lg bg-gray-900 px-3 py-2.5 text-sm font-medium text-white hover:bg-black transition-colors"
                >
                  <UserPlus className="h-4 w-4" /> New Contact
                </button>
              </div>
            )}
          </div>

          {/* Calendar */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Calendar</label>
            {loadingCalendars ? (
              <div className="h-10 bg-gray-100 rounded-lg animate-pulse" />
            ) : calendarError ? (
              <div className="rounded-lg bg-red-50 border border-red-200 p-3">
                <p className="text-sm text-red-600">{calendarError}</p>
              </div>
            ) : (
              <select
                value={calendarId}
                onChange={(e) => setCalendarId(e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-gray-900"
                required
              >
                {calendars.map((cal) => (
                  <option key={cal.id} value={cal.id}>{cal.name}</option>
                ))}
              </select>
            )}
          </div>

          {/* Available date */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Available date</label>
            {slotsLoading ? (
              <div className="h-10 bg-gray-100 rounded-lg animate-pulse" />
            ) : slotsError ? (
              <div className="rounded-lg bg-amber-50 border border-amber-200 p-2 text-xs text-amber-700">
                Couldn’t load availability: {slotsError}
              </div>
            ) : availableDates.length === 0 ? (
              <div className="rounded-lg bg-amber-50 border border-amber-200 p-2 text-xs text-amber-700">
                No open slots in the next 30 days for this calendar.
              </div>
            ) : (
              <select
                value={date}
                onChange={(e) => { setDate(e.target.value); setSelectedSlot('') }}
                className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-gray-900"
              >
                {availableDates.map((d) => (
                  <option key={d} value={d}>
                    {format(parseISO(d), 'EEE, MMM d, yyyy')} · {slotsByDate[d].length} slot{slotsByDate[d].length === 1 ? '' : 's'}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Available time slots (real availability from the CRM) */}
          {!slotsLoading && !slotsError && availableDates.length > 0 && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Available times</label>
              {daySlots.length === 0 ? (
                <p className="text-xs text-gray-400">No open times on this date — pick another date.</p>
              ) : (
                <div className="grid grid-cols-4 gap-1.5 max-h-40 overflow-y-auto">
                  {daySlots.map((slot) => {
                    const sel = selectedSlot === slot
                    return (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => setSelectedSlot(slot)}
                        className={`rounded-lg border px-2 py-1.5 text-xs font-medium transition-colors ${
                          sel ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-200 text-gray-700 hover:bg-gray-50'
                        }`}
                      >
                        {format(parseISO(slot), 'h:mm a')}
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {/* Duration */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Duration</label>
            <select
              value={duration}
              onChange={(e) => setDuration(Number(e.target.value))}
              className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-gray-900"
            >
              {[15, 30, 45, 60, 90, 120].map((d) => (
                <option key={d} value={d}>{d} minutes</option>
              ))}
            </select>
          </div>

          {/* Title / Service */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Service / Title <span className="text-gray-400 font-normal">(optional)</span></label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Consultation, Follow-up, Onboarding call"
              className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-gray-900"
            />
          </div>

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 border border-gray-300 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !selectedContact || !calendarId || !selectedSlot}
              className="flex-1 py-2.5 bg-gray-900 text-white rounded-lg text-sm font-medium hover:bg-black disabled:opacity-50"
            >
              {submitting ? 'Booking...' : 'Book Appointment'}
            </button>
          </div>
        </form>
      </div>

      {showNewContact && (
        <NewContactModal
          onClose={() => setShowNewContact(false)}
          onCreated={(p: Contact) => {
            setSelectedContact({
              id: p.id,
              first_name: p.first_name,
              last_name: p.last_name,
              email: p.email ?? null,
              primary_phone: p.primary_phone ?? null,
              ghl_contact_id: (p as { ghl_contact_id?: string | null }).ghl_contact_id ?? null,
            })
            setContactQuery('')
            setShowContactDropdown(false)
            setShowNewContact(false)
          }}
        />
      )}
    </div>
  )
}

// ── Calendar Views ─────────────────────────────────────────────────────────

function DayView({ date, appointments, onSelect, onCheckIn, checkingIn, crmLocationId, highlightId }: {
  date: Date
  appointments: CalendarClientProps['appointments']
  onSelect: (a: CalendarClientProps['appointments'][0]) => void
  onCheckIn: (id: string, ghlId: string) => void
  checkingIn: string | null
  crmLocationId?: string | null
  highlightId?: string | null
}) {
  const hours = Array.from({ length: 14 }, (_, i) => i + 7) // 7am–9pm
  const highlightRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    if (highlightId && highlightRef.current) {
      highlightRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
  }, [highlightId, date])

  return (
    <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
      {hours.map((hour) => {
        const hourAppts = appointments.filter((a) => {
          const h = parseInt(a.appointment_time?.split(':')[0] || '0')
          return h === hour
        })
        return (
          <div key={hour} className="flex border-b border-gray-100 last:border-0 min-h-16">
            <div className="w-16 py-2 pr-2 text-right text-xs text-gray-400 shrink-0 border-r border-gray-100">
              {format(new Date().setHours(hour, 0, 0, 0), 'h a')}
            </div>
            <div className="flex-1 p-1 space-y-1">
              {hourAppts.map((appt) => {
                const contact = appt.contacts
                const name = contact ? `${contact.first_name} ${contact.last_name}`.trim() : ''
                const color = getEventColor(appt.treatment_type)
                const crmUrl = crmContactUrl(crmLocationId, appt.ghl_contact_id)
                const providerLabel = cleanProvider(appt.provider_display || appt.provider_name)
                const isHighlighted = highlightId === appt.id
                return (
                  <div
                    key={appt.id}
                    ref={isHighlighted ? highlightRef : undefined}
                    onClick={() => onSelect(appt)}
                    className={`rounded-lg p-2 cursor-pointer hover:opacity-90 transition-all ${
                      isHighlighted ? 'ring-2 ring-gray-900 ring-offset-1 shadow-md animate-pulse' : ''
                    }`}
                    style={{ borderLeft: `4px solid ${color}`, backgroundColor: `${color}18` }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {/* Clickable contact name → CRM contact */}
                          {crmUrl ? (
                            <a
                              href={crmUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              title="Open contact in CRM"
                              className="text-sm font-semibold text-gray-900 truncate hover:text-[#0a0a0a] hover:underline"
                            >
                              {name || 'Unsynced contact'}
                            </a>
                          ) : (
                            <p className="text-sm font-semibold text-gray-900 truncate">{name || 'Unknown'}</p>
                          )}
                          {crmUrl && (
                            <a
                              href={crmUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              title="Open conversation in CRM"
                              className="hidden lg:inline-flex shrink-0 rounded p-0.5 text-[#0a0a0a] hover:bg-gray-100"
                            >
                              <MessageCircle className="h-3.5 w-3.5" />
                            </a>
                          )}
                        </div>
                        <p className="text-xs text-gray-600 truncate">{appt.treatment_type || 'Appointment'}</p>
                        <p className="text-xs text-gray-400">{appt.appointment_time?.slice(0, 5)} · {appt.duration_minutes}min</p>
                        {providerLabel && (
                          <p className="text-xs text-gray-500 truncate flex items-center gap-1 mt-0.5">
                            <Stethoscope className="h-3 w-3 text-gray-400 shrink-0" />
                            {providerLabel}
                          </p>
                        )}
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <ArrivalBadge status={appt.arrival_status} />
                        {appt.arrival_status !== 'checked-in' && (
                          <button
                            onClick={(e) => { e.stopPropagation(); onCheckIn(appt.id, appt.ghl_event_id) }}
                            disabled={checkingIn === appt.id}
                            className="text-xs px-2 py-0.5 bg-green-600 text-white rounded hover:bg-green-700 disabled:opacity-50"
                          >
                            {checkingIn === appt.id ? '...' : 'Check In'}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )
      })}
      {appointments.length === 0 && (
        <div className="py-16 text-center text-gray-400">
          <Calendar className="h-10 w-10 mx-auto mb-2 opacity-30" />
          <p className="text-sm">No appointments for this day</p>
        </div>
      )}
    </div>
  )
}

function WeekView({ currentDate, appointments, onDayClick, onSelect }: {
  currentDate: Date
  appointments: CalendarClientProps['appointments']
  onDayClick: (d: Date) => void
  onSelect: (a: CalendarClientProps['appointments'][0]) => void
}) {
  const weekStart = startOfWeek(currentDate, { weekStartsOn: 1 })
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i))

  return (
    <div className="bg-white rounded-xl border border-gray-200 overflow-x-auto">
      <div className="min-w-[840px]">
      <div className="grid grid-cols-7 border-b border-gray-200">
        {days.map((day) => (
          <div
            key={day.toISOString()}
            onClick={() => onDayClick(day)}
            className={`p-3 text-center cursor-pointer hover:bg-gray-50 border-r last:border-r-0 border-gray-100 ${
              isSameDay(day, new Date()) ? 'bg-gray-100' : ''
            }`}
          >
            <p className="text-xs text-gray-500 uppercase">{format(day, 'EEE')}</p>
            <p className={`text-lg font-semibold mt-0.5 ${isSameDay(day, new Date()) ? 'text-gray-900' : 'text-gray-900'}`}>
              {format(day, 'd')}
            </p>
            <p className="text-xs text-gray-400">
              {appointments.filter((a) => isSameDay(parseISO(a.appointment_date), day)).length} appts
            </p>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7 divide-x divide-gray-100 min-h-96">
        {days.map((day) => {
          const dayAppts = appointments.filter((a) => isSameDay(parseISO(a.appointment_date), day))
          return (
            <div key={day.toISOString()} className="p-2 space-y-1">
              {dayAppts.map((appt) => {
                const color = getEventColor(appt.treatment_type)
                const contact = appt.contacts
                return (
                  <div
                    key={appt.id}
                    onClick={() => onSelect(appt)}
                    className="rounded-md p-1.5 cursor-pointer text-xs"
                    style={{ backgroundColor: `${color}20`, borderLeft: `3px solid ${color}` }}
                  >
                    <p className="font-medium text-gray-800 truncate">
                      {contact ? `${contact.first_name} ${contact.last_name}` : 'Contact'}
                    </p>
                    <p className="text-gray-500">{appt.appointment_time?.slice(0, 5)}</p>
                  </div>
                )
              })}
            </div>
          )
        })}
      </div>
      </div>
    </div>
  )
}

function MonthView({ currentDate, appointments, onDayClick, highlightIds, focusDate }: {
  currentDate: Date
  appointments: CalendarClientProps['appointments']
  onDayClick: (d: Date) => void
  highlightIds?: Set<string> | null
  focusDate?: string | null
}) {
  const monthStart = startOfMonth(currentDate)
  const monthEnd = endOfMonth(currentDate)
  const calStart = startOfWeek(monthStart, { weekStartsOn: 1 })
  const calEnd = endOfWeek(monthEnd, { weekStartsOn: 1 })
  const days = eachDayOfInterval({ start: calStart, end: calEnd })

  return (
    <div className="bg-white rounded-xl border border-gray-200 overflow-x-auto">
      <div className="min-w-[840px]">
      <div className="grid grid-cols-7 border-b border-gray-200">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
          <div key={d} className="p-2 text-center text-xs font-semibold text-gray-500 uppercase">{d}</div>
        ))}
      </div>
      <div className="grid grid-cols-7 divide-x divide-y divide-gray-100">
        {days.map((day) => {
          const dayAppts = appointments.filter((a) => isSameDay(parseISO(a.appointment_date), day))
          const isCurrentMonth = day.getMonth() === currentDate.getMonth()
          const isToday = isSameDay(day, new Date())
          const isFocus = !!focusDate && isSameDay(parseISO(focusDate), day)
          const hasSynced = dayAppts.some((a) => highlightIds?.has(a.id))
          return (
            <div
              key={day.toISOString()}
              onClick={() => onDayClick(day)}
              className={`min-h-24 p-2 cursor-pointer transition-all ${!isCurrentMonth ? 'opacity-40' : ''} ${
                isFocus ? 'bg-gray-100 ring-2 ring-inset ring-gray-900 animate-pulse' : hasSynced ? 'bg-gray-100/60' : 'hover:bg-gray-50'
              }`}
            >
              <p className={`text-sm font-medium mb-1 ${isToday ? 'text-gray-900 font-bold' : 'text-gray-700'}`}>
                {format(day, 'd')}
              </p>
              {dayAppts.slice(0, 2).map((appt) => {
                const color = getEventColor(appt.treatment_type)
                const isHi = highlightIds?.has(appt.id)
                return (
                  <div
                    key={appt.id}
                    className={`text-xs rounded px-1 py-0.5 mb-0.5 truncate ${isHi ? 'ring-1 ring-gray-900 font-semibold' : ''}`}
                    style={{ backgroundColor: `${color}20`, color }}
                  >
                    {appt.appointment_time?.slice(0, 5)} {appt.contacts?.first_name || ''}
                  </div>
                )
              })}
              {dayAppts.length > 2 && (
                <p className="text-xs text-gray-400">+{dayAppts.length - 2} more</p>
              )}
            </div>
          )
        })}
      </div>
      </div>
    </div>
  )
}

function ArrivalBadge({ status }: { status: string | null }) {
  if (!status) return null
  const map: Record<string, { label: string; cls: string }> = {
    'checked-in': { label: 'Checked In', cls: 'bg-green-100 text-green-700' },
    'on-time': { label: 'On Time', cls: 'bg-gray-200 text-gray-900' },
    'late': { label: 'Late', cls: 'bg-red-100 text-red-700' },
    'early': { label: 'Early', cls: 'bg-yellow-100 text-yellow-700' },
  }
  const s = map[status]
  if (!s) return null
  return <span className={`text-xs px-1.5 py-0.5 rounded ${s.cls}`}>{s.label}</span>
}

function AppointmentDetail({ appointment, onClose, onCheckIn, checkingIn, crmLocationId, staff, onReassign, onNoShow, busy }: {
  appointment: CalendarClientProps['appointments'][0]
  onClose: () => void
  onCheckIn: (id: string, ghlId: string) => void
  checkingIn: string | null
  crmLocationId?: string | null
  staff: StaffUser[]
  onReassign: (appt: CalendarClientProps['appointments'][0], userId: string) => void
  onNoShow: (appt: CalendarClientProps['appointments'][0]) => void
  busy: boolean
}) {
  const contact = appointment.contacts
  const color = getEventColor(appointment.treatment_type)
  const crmUrl = crmContactUrl(crmLocationId, appointment.ghl_contact_id)
  const providerLabel = cleanProvider(appointment.provider_display || appointment.provider_name)

  return (
    <div className="rounded-xl border border-gray-200 overflow-hidden">
      <div className="p-3 text-white text-sm font-semibold" style={{ backgroundColor: color }}>
        <div className="flex justify-between items-center">
          <span>Appointment Details</span>
          <button onClick={onClose} className="text-white/70 hover:text-white">✕</button>
        </div>
      </div>
      <div className="p-4 space-y-3">
        {contact ? (
          <div>
            <p className="text-xs text-gray-500 mb-0.5">Contact</p>
            <div className="flex items-center gap-2">
              <Link href={`/contacts/${appointment.contact_id || contact.id}`} className="text-sm font-semibold text-gray-900 hover:underline">
                {contact.first_name} {contact.last_name}
              </Link>
              {crmUrl && (
                <a
                  href={crmUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Open contact in CRM"
                  className="hidden lg:inline-flex shrink-0 rounded p-0.5 text-[#0a0a0a] hover:bg-gray-100"
                >
                  <MessageCircle className="h-4 w-4" />
                </a>
              )}
            </div>
            <p className="text-xs text-gray-500">{formatPhone(contact.primary_phone)}</p>
          </div>
        ) : crmUrl ? (
          <div>
            <p className="text-xs text-gray-500 mb-0.5">Contact</p>
            <a href={crmUrl} target="_blank" rel="noopener noreferrer" className="hidden lg:inline-flex items-center gap-1.5 text-sm font-semibold text-[#0a0a0a] hover:underline">
              <MessageCircle className="h-4 w-4" /> Open in CRM
            </a>
            <p className="text-xs text-gray-400">Not yet synced as a contact</p>
          </div>
        ) : null}
        <div>
          <p className="text-xs text-gray-500 mb-0.5">Service</p>
          <p className="text-sm font-medium">{appointment.treatment_type || 'Not specified'}</p>
        </div>
        {/* Provider — shows the assigned staff name and allows reassignment */}
        <div>
          <p className="text-xs text-gray-500 mb-0.5">Provider</p>
          {providerLabel && (
            <p className="text-sm font-medium flex items-center gap-1.5 mb-1">
              <Stethoscope className="h-3.5 w-3.5 text-gray-400" /> {providerLabel}
            </p>
          )}
          {staff.length > 0 ? (
            <select
              value={appointment.provider_user_id || ''}
              disabled={busy}
              onChange={(e) => e.target.value && onReassign(appointment, e.target.value)}
              className="w-full rounded-lg border border-gray-300 px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-gray-900 disabled:opacity-50"
            >
              <option value="">{providerLabel ? 'Reassign to…' : 'Assign provider…'}</option>
              {staff.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          ) : (
            !providerLabel && <p className="text-sm text-gray-400">Unassigned</p>
          )}
        </div>
        <div className="flex gap-4">
          <div>
            <p className="text-xs text-gray-500 mb-0.5">Time</p>
            <p className="text-sm font-medium">{appointment.appointment_time?.slice(0, 5)}</p>
          </div>
          <div>
            <p className="text-xs text-gray-500 mb-0.5">Duration</p>
            <p className="text-sm font-medium">{appointment.duration_minutes || 30}min</p>
          </div>
        </div>
        <div>
          <p className="text-xs text-gray-500 mb-0.5">Status</p>
          <ArrivalBadge status={appointment.arrival_status} />
          {!appointment.arrival_status && <span className="text-xs text-gray-400">Not arrived</span>}
        </div>

        <div className="space-y-2 pt-2 border-t border-gray-100">
          {appointment.arrival_status === 'no-show' && (
            <p className="text-center text-sm font-medium text-red-600">Marked as no-show</p>
          )}
          <div className="flex gap-2">
            {appointment.arrival_status !== 'checked-in' && (
              <button
                onClick={() => onCheckIn(appointment.id, appointment.ghl_event_id)}
                disabled={checkingIn === appointment.id}
                className="flex-1 flex items-center justify-center gap-2 py-2 rounded-lg bg-green-600 text-white text-sm font-medium hover:bg-green-700 disabled:opacity-50"
              >
                <CheckCircle className="h-4 w-4" />
                {checkingIn === appointment.id ? 'Checking in...' : 'Check In'}
              </button>
            )}
            {appointment.arrival_status !== 'no-show' && (
              <button
                onClick={() => onNoShow(appointment)}
                disabled={busy}
                className="flex-1 flex items-center justify-center gap-2 py-2 rounded-lg border border-red-200 text-red-600 text-sm font-medium hover:bg-red-50 disabled:opacity-50"
              >
                <X className="h-4 w-4" />
                {busy ? 'Saving…' : 'No Show'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
