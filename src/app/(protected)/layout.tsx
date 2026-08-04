import { redirect } from 'next/navigation'
import { headers } from 'next/headers'
import { query } from '@/lib/db/pool'
import { getAuthUserFromCookies } from '@/lib/auth/middleware'
import { canAccess } from '@/lib/auth/permissions'
import { NavShell } from '@/components/layout/NavShell'
import { SessionKeeper } from '@/components/auth/SessionKeeper'
import { AutoSync } from '@/components/sync/AutoSync'
import { FlowTicker } from '@/components/flows/FlowTicker'
import { OnboardingTour } from '@/components/onboarding/OnboardingTour'
import { AccountSetup } from '@/components/account/AccountSetup'
import { getClinicContext, getActiveClinicId, isSuperAdmin } from '@/lib/clinics/context'
import { getClinicFeatures } from '@/lib/features'
import { UserProfile } from '@/types'

// Route prefix → feature key (mirrors the sidebar's FEATURE_KEY map).
const ROUTE_FEATURE: Record<string, string> = {
  '/conversations': 'conversations',
  '/opportunities': 'opportunities',
  '/calendar': 'calendar',
  '/payments': 'payments',
  '/products': 'products',
  '/automation': 'automation',
  '/reports': 'reports',
}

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

  // Enforce per-location feature switches (direct-URL protection).
  const activeClinicId = await getActiveClinicId().catch(() => null)
  const features = await getClinicFeatures(activeClinicId)
  const featureKey = Object.entries(ROUTE_FEATURE).find(([prefix]) =>
    pathname === prefix || pathname.startsWith(prefix + '/')
  )?.[1]
  if (featureKey && features[featureKey] === false) {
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
    <NavShell
      user={safeProfile as UserProfile}
      viewMode={viewMode}
      clinics={clinics}
      activeClinic={activeClinic}
      superAdmin={isSuperAdmin(user.email)}
      features={features}
    >
      <SessionKeeper />
      <AutoSync />
      <FlowTicker />
      <AccountSetup hasName={!!(safeProfile as UserProfile).full_name} />
      <OnboardingTour />
      {children}
    </NavShell>
  )
}
