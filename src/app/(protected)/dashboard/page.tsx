import { query } from '@/lib/db/pool'
import { getAuthUserFromCookies } from '@/lib/auth/middleware'
import { getActiveClinicId } from '@/lib/clinics/context'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Users, Calendar, DollarSign, UserPlus, Zap } from 'lucide-react'
import Link from 'next/link'
import { formatDate } from '@/lib/utils'

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })

export default async function DashboardPage() {
  const user = await getAuthUserFromCookies()
  const today = new Date().toISOString().split('T')[0]
  const cid = await getActiveClinicId()

  const [
    { rows: profileRows },
    { rows: contactCountRows },
    { rows: todayAppts },
    { rows: revenueRows },
    { rows: newContactRows },
    { rows: recentContacts },
  ] = await Promise.all([
    query(`SELECT * FROM user_profiles WHERE id = $1 LIMIT 1`, [user?.id ?? '00000000-0000-0000-0000-000000000000']),
    query(`SELECT COUNT(*)::int AS count FROM contacts WHERE status = 'Active' AND deleted_at IS NULL AND clinic_id IS NOT DISTINCT FROM $1`, [cid]),
    query(
      `SELECT a.id, a.appointment_time, a.treatment_type, a.status,
              c.first_name, c.last_name
         FROM ghl_appointments_cache a
    LEFT JOIN contacts c ON c.id = a.contact_id
        WHERE a.appointment_date >= $1 AND a.appointment_date <= $1 AND a.status != 'cancelled'
          AND a.clinic_id IS NOT DISTINCT FROM $2
     ORDER BY a.appointment_time`,
      [today, cid]
    ),
    query(
      `SELECT COALESCE(SUM(amount), 0)::float AS total
         FROM ghl_transactions_cache
        WHERE COALESCE(created_at_ghl, synced_at) >= NOW() - INTERVAL '30 days'
          AND (status ILIKE 'succeeded' OR status ILIKE 'paid' OR status ILIKE 'success' OR status ILIKE 'completed')
          AND clinic_id IS NOT DISTINCT FROM $1`,
      [cid]
    ),
    query(
      `SELECT COUNT(*)::int AS count FROM contacts
        WHERE created_at >= NOW() - INTERVAL '7 days' AND deleted_at IS NULL
          AND clinic_id IS NOT DISTINCT FROM $1`,
      [cid]
    ),
    query(
      `SELECT id, first_name, last_name, email, created_at FROM contacts
        WHERE deleted_at IS NULL AND clinic_id IS NOT DISTINCT FROM $1
     ORDER BY created_at DESC
        LIMIT 5`,
      [cid]
    ),
  ])

  const profile = profileRows[0]
  const contactCount = Number(contactCountRows[0]?.count ?? 0)
  const revenue30d = Number(revenueRows[0]?.total ?? 0)
  const newContacts7d = Number(newContactRows[0]?.count ?? 0)

  const greeting = () => {
    const h = new Date().getHours()
    if (h < 12) return 'Good morning'
    if (h < 17) return 'Good afternoon'
    return 'Good evening'
  }

  const displayName = profile?.full_name?.split(' ')[0] || user?.email?.split('@')[0] || 'there'

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-gray-900">
          {greeting()}, {displayName}
        </h1>
        <p className="text-gray-500 text-sm mt-1">{formatDate(new Date())}</p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Active Contacts"
          value={contactCount?.toString() || '0'}
          icon={<Users className="h-5 w-5 text-gray-900" />}
          bg="bg-gray-100"
          href="/contacts"
        />
        <StatCard
          title="Today's Appointments"
          value={todayAppts?.length?.toString() || '0'}
          icon={<Calendar className="h-5 w-5 text-green-600" />}
          bg="bg-green-50"
          href="/calendar"
        />
        <StatCard
          title="Revenue (30d)"
          value={usd.format(revenue30d)}
          icon={<DollarSign className="h-5 w-5 text-emerald-600" />}
          bg="bg-emerald-50"
          href="/payments"
        />
        <StatCard
          title="New Contacts (7d)"
          value={newContacts7d.toString()}
          icon={<UserPlus className="h-5 w-5 text-purple-600" />}
          bg="bg-purple-50"
          href="/contacts"
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Today's Schedule */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between">
              <span>Today&apos;s Schedule</span>
              <Link href="/calendar" className="text-sm text-gray-900 hover:text-gray-900 font-normal">
                View all →
              </Link>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {!todayAppts || todayAppts.length === 0 ? (
              <div className="text-center py-8 text-gray-400">
                <Calendar className="h-8 w-8 mx-auto mb-2 opacity-40" />
                <p className="text-sm">No appointments today</p>
              </div>
            ) : (
              <div className="space-y-2">
                {todayAppts.slice(0, 5).map((appt: Record<string, string>) => {
                  const name = [appt.first_name, appt.last_name].filter(Boolean).join(' ') || 'Contact'
                  return (
                    <div key={appt.id} className="flex items-center gap-3 p-3 rounded-lg bg-gray-50">
                      <div className="text-xs font-mono text-gray-500 w-16 shrink-0">
                        {appt.appointment_time?.slice(0, 5)}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-gray-900 truncate">{name}</p>
                        <p className="text-xs text-gray-500 truncate">{appt.treatment_type || 'Appointment'}</p>
                      </div>
                      <span className={`text-xs px-2 py-0.5 rounded-full ${
                        appt.status === 'confirmed' ? 'bg-green-100 text-green-700' :
                        appt.status === 'checked-in' ? 'bg-gray-200 text-gray-900' :
                        'bg-gray-100 text-gray-600'
                      }`}>
                        {appt.status}
                      </span>
                    </div>
                  )
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Recent Contacts */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between">
              <span>Recent Contacts</span>
              <Link href="/contacts" className="text-sm text-gray-900 hover:text-gray-900 font-normal">
                View all →
              </Link>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {!recentContacts || recentContacts.length === 0 ? (
              <div className="text-center py-8 text-gray-400">
                <Users className="h-8 w-8 mx-auto mb-2 opacity-40" />
                <p className="text-sm">No contacts yet</p>
              </div>
            ) : (
              <div className="space-y-2">
                {recentContacts.map((contact: Record<string, string>) => {
                  const name = [contact.first_name, contact.last_name].filter(Boolean).join(' ') || 'Contact'
                  return (
                    <Link
                      key={contact.id}
                      href={`/contacts/${contact.id}`}
                      className="flex items-center gap-3 p-3 rounded-lg bg-gray-50 hover:bg-gray-100 transition-colors"
                    >
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-gray-900 truncate">{name}</p>
                        <p className="text-xs text-gray-500 truncate">{contact.email || '—'}</p>
                      </div>
                      <span className="text-xs text-gray-400 shrink-0">{formatDate(contact.created_at)}</span>
                    </Link>
                  )
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Quick Actions */}
      <Card>
        <CardHeader>
          <CardTitle>Quick Actions</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <QuickAction href="/contacts?new=1" icon={<UserPlus className="h-6 w-6 text-gray-900" />} label="New Contact" />
            <QuickAction href="/calendar" icon={<Calendar className="h-6 w-6 text-gray-900" />} label="Calendar" />
            <QuickAction href="/settings/ghl" icon={<Zap className="h-6 w-6 text-gray-900" />} label="CRM Settings" />
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

function StatCard({ title, value, icon, bg, href }: {
  title: string
  value: string
  icon: React.ReactNode
  bg: string
  href: string
}) {
  return (
    <Link href={href}>
      <Card className="hover:shadow-md transition-shadow cursor-pointer">
        <CardContent className="p-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-500">{title}</p>
              <p className="text-3xl font-bold text-gray-900 mt-1">{value}</p>
            </div>
            <div className={`rounded-xl p-3 ${bg}`}>{icon}</div>
          </div>
        </CardContent>
      </Card>
    </Link>
  )
}

function QuickAction({ href, icon, label }: { href: string; icon: React.ReactNode; label: string }) {
  return (
    <Link
      href={href}
      className="flex flex-col items-center gap-2 rounded-xl border border-gray-200 bg-white p-4 text-sm font-medium text-gray-700 hover:bg-gray-50 hover:border-gray-300 transition-colors"
    >
      {icon}
      <span>{label}</span>
    </Link>
  )
}
