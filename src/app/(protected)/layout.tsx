import { redirect } from 'next/navigation'
import { headers } from 'next/headers'
import { query } from '@/lib/db/pool'
import { getAuthUserFromCookies } from '@/lib/auth/middleware'
import { canAccess } from '@/lib/auth/permissions'
import { Sidebar } from '@/components/layout/Sidebar'
import { SessionKeeper } from '@/components/auth/SessionKeeper'
import { AutoSync } from '@/components/sync/AutoSync'
import { OnboardingTour } from '@/components/onboarding/OnboardingTour'
import { AccountSetup } from '@/components/account/AccountSetup'
import { getClinicContext, isSuperAdmin } from '@/lib/clinics/context'
import { UserProfile } from '@/types'

export default async function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const user = await getAuthUserFromCookies()

  if (!user) {
    redirect('/login')
  }

  // Enforce role-based access to app areas (direct-URL protection).
  const pathname = (await headers()).get('x-app-path') || ''
  if (pathname && !canAccess(user.role, pathname)) {
    redirect('/dashboard')
  }

  const { rows } = await query(`SELECT * FROM user_profiles WHERE id = $1 LIMIT 1`, [user.id])
  let profile = rows[0]

  // Auto-create profile if missing (first login).
  if (!profile) {
    const { rows: created } = await query(
      `INSERT INTO user_profiles (id, email, full_name, role)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email
       RETURNING *`,
      [user.id, user.email, null, user.role]
    )
    profile = created[0]
  }

  const safeProfile = profile ?? {
    id: user.id,
    email: user.email,
    full_name: null,
    role: user.role || 'Admin',
    phone: null,
    timezone: null,
    practice_id: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }

  const { viewMode, clinics, activeClinic } = await getClinicContext((safeProfile as UserProfile).role, user.email)

  return (
    <div className="flex h-screen bg-gray-50">
      <SessionKeeper />
      <AutoSync />
      <AccountSetup hasName={!!(safeProfile as UserProfile).full_name} />
      <OnboardingTour />
      <Sidebar
        user={safeProfile as UserProfile}
        viewMode={viewMode}
        clinics={clinics}
        activeClinic={activeClinic}
        superAdmin={isSuperAdmin(user.email)}
      />
      <div className="flex flex-1 flex-col overflow-hidden min-w-0">
        {/* Spacer for the fixed mobile top bar (hidden on desktop) */}
        <div className="h-14 shrink-0 lg:hidden" />
        <main className="flex-1 overflow-y-auto">
          {children}
        </main>
      </div>
    </div>
  )
}
