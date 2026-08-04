import Link from 'next/link'
import { Card, CardContent } from '@/components/ui/card'
import { ChevronRight, Zap, Users } from 'lucide-react'
import { getAuthUserFromCookies } from '@/lib/auth/middleware'
import { getClinicContext, isSuperAdmin } from '@/lib/clinics/context'
import { ViewModeToggle } from '@/components/settings/ViewModeToggle'
import { FeatureTogglesCard } from '@/components/settings/FeatureTogglesCard'

const sections = [
  { href: '/settings/ghl', icon: Zap, label: 'CRM Integration', desc: 'Connect your CRM for scheduling, payments, and contact sync', color: 'text-orange-500' },
  { href: '/users', icon: Users, label: 'Team', desc: 'Manage team members, roles, and locations', color: 'text-purple-500' },
]

export default async function SettingsPage() {
  const user = await getAuthUserFromCookies()
  const superAdmin = isSuperAdmin(user?.email)
  const { viewMode } = await getClinicContext(user?.role, user?.email)

  return (
    <div className="p-6 max-w-2xl space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Settings</h1>
        <p className="text-sm text-gray-500 mt-1">Configure your integrations and preferences</p>
      </div>
      {superAdmin && <ViewModeToggle initialMode={viewMode} />}
      {sections.map((s) => (
        <Link key={s.href} href={s.href}>
          <Card className="hover:shadow-md transition-shadow cursor-pointer">
            <CardContent className="p-5">
              <div className="flex items-center gap-4">
                <div className={`rounded-xl bg-gray-100 p-3 ${s.color}`}>
                  <s.icon className="h-5 w-5" />
                </div>
                <div className="flex-1">
                  <p className="font-semibold text-gray-900">{s.label}</p>
                  <p className="text-sm text-gray-500">{s.desc}</p>
                </div>
                <ChevronRight className="h-4 w-4 text-gray-400" />
              </div>
            </CardContent>
          </Card>
        </Link>
      ))}
      <FeatureTogglesCard />
    </div>
  )
}
