'use client'
import Link from 'next/link'
import { useState, useEffect } from 'react'
import { usePathname } from 'next/navigation'
import {
  LayoutDashboard, Users, Calendar, Package,
  Settings, LogOut, UserCog, ChevronsUpDown, Check, Building2, Network,
  BarChart3, PlayCircle, Menu, X, CreditCard, MessageSquare, Target, Workflow,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { UserProfile } from '@/types'
import { BrandLogo } from './BrandLogo'
import type { Clinic, ViewMode } from '@/lib/clinics/context'
import { toast } from 'sonner'
import { VideoWalkthroughModal } from '@/components/onboarding/VideoWalkthroughModal'
import { ProfileModal } from '@/components/account/ProfileModal'

// One-line explanations used by the first-run guided tour (keyed by route).
const TAB_DESC: Record<string, string> = {
  '/dashboard': 'Your home base — today’s appointments, new contacts, and key stats at a glance.',
  '/contacts': 'Create and find contacts. “New Contact” adds them here and to your CRM automatically.',
  '/conversations': 'SMS and email threads with your contacts — read and reply without leaving the app.',
  '/calendar': 'Book appointments, manage your calendars, and check contacts in when they arrive.',
  '/opportunities': 'Your sales pipelines — drag deals between stages and track values.',
  '/payments': 'Invoices, orders, transactions, subscriptions, and coupons — synced from your CRM.',
  '/products': 'Your product catalog, synced from the CRM.',
  '/automation': 'CRM workflows and form submissions — trigger automations with tags.',
  '/reports': 'Appointments, new contacts, and revenue — with CSV export.',
  '/users': 'Add teammates, set roles, reset passwords, and manage access.',
  '/settings': 'Connect your CRM and manage workspace preferences.',
}

interface SidebarProps {
  user: UserProfile
  viewMode: ViewMode
  clinics: Clinic[]
  activeClinic: Clinic | null
  superAdmin?: boolean
}

// Agency (Super-Admin) view navigation.
const agencyNav = [
  { href: '/director', icon: LayoutDashboard, label: 'Dashboard' },
  { href: '/director/locations', icon: Building2, label: 'Locations' },
  { href: '/director/staff', icon: UserCog, label: 'Team' },
]

// Users lives under Settings; Settings itself is pinned to the bottom.
const adminNav = [
  { href: '/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
  { href: '/contacts', icon: Users, label: 'Contacts' },
  { href: '/conversations', icon: MessageSquare, label: 'Conversations' },
  { href: '/calendar', icon: Calendar, label: 'Calendar' },
  { href: '/opportunities', icon: Target, label: 'Opportunities' },
  { href: '/payments', icon: CreditCard, label: 'Payments' },
  { href: '/products', icon: Package, label: 'Products' },
  { href: '/automation', icon: Workflow, label: 'Automation' },
  { href: '/reports', icon: BarChart3, label: 'Reports' },
]
const providerNav = [
  { href: '/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
  { href: '/contacts', icon: Users, label: 'Contacts' },
  { href: '/conversations', icon: MessageSquare, label: 'Conversations' },
  { href: '/calendar', icon: Calendar, label: 'My Schedule' },
  { href: '/opportunities', icon: Target, label: 'Opportunities' },
  { href: '/payments', icon: CreditCard, label: 'Payments' },
]
const staffNav = [
  { href: '/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
  { href: '/contacts', icon: Users, label: 'Contacts' },
  { href: '/conversations', icon: MessageSquare, label: 'Conversations' },
  { href: '/calendar', icon: Calendar, label: 'Appointments' },
  { href: '/opportunities', icon: Target, label: 'Opportunities' },
  { href: '/payments', icon: CreditCard, label: 'Payments' },
]

// Super-admin location/agency switcher. Lets the platform owner jump into the
// agency (Super-Admin) view or into a specific location's context.
function SuperAdminSwitcher({ clinics, activeClinic, viewMode }: { clinics: Clinic[]; activeClinic: Clinic | null; viewMode: ViewMode }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const isAgency = viewMode === 'director'

  async function enterAgency() {
    setBusy(true)
    try {
      const res = await fetch('/api/settings/view-mode', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'director' }) })
      if (!res.ok) throw new Error('failed')
      window.location.href = '/director'
    } catch { toast.error('Could not switch view'); setBusy(false) }
  }

  async function enterLocation(id: string) {
    setBusy(true)
    try {
      // Enter clinic view for the chosen location.
      await fetch('/api/settings/view-mode', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'clinic' }) })
      await fetch('/api/clinics/switch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clinic_id: id }) })
      window.location.href = '/dashboard'
    } catch { toast.error('Could not switch location'); setBusy(false) }
  }

  return (
    <div className="relative min-w-0 flex-1">
      <button onClick={() => setOpen((v) => !v)} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-gray-50 transition-colors">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold text-[#141414]">{isAgency ? 'Super-Admin View' : (activeClinic?.name || 'Select location')}</p>
          <p className="text-[11px] font-medium text-[#73BCDD]">{isAgency ? 'All locations' : 'Location'}</p>
        </div>
        <ChevronsUpDown className="h-4 w-4 shrink-0 text-gray-400" />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute left-0 right-0 top-full z-20 mt-1 max-h-80 overflow-y-auto rounded-xl border border-gray-200 bg-white py-1 shadow-lg">
            <button onClick={enterAgency} disabled={busy} className={cn('flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm hover:bg-gray-50', isAgency ? 'text-[#2a779b] font-semibold' : 'text-gray-700')}>
              <Network className="h-4 w-4 shrink-0 text-[#73BCDD]" />
              <span className="flex-1">Super-Admin View</span>
              {isAgency && <Check className="h-3.5 w-3.5 text-[#73BCDD]" />}
            </button>
            <p className="px-3 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-gray-400">Locations</p>
            {clinics.map((c) => {
              const active = !isAgency && c.id === activeClinic?.id
              return (
                <button key={c.id} onClick={() => enterLocation(c.id)} disabled={busy}
                  className={cn('flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm hover:bg-gray-50', active ? 'text-[#2a779b] font-semibold' : 'text-gray-700')}>
                  <Building2 className={cn('h-4 w-4 shrink-0', active ? 'text-[#73BCDD]' : 'text-gray-300')} />
                  <span className="min-w-0 flex-1 truncate">
                    {c.name}
                    {c.is_primary && <span className="ml-1.5 text-[10px] text-gray-400">· primary</span>}
                    {c.city && <span className="block text-[11px] text-gray-400">{c.city}{c.state ? `, ${c.state}` : ''}</span>}
                  </span>
                  {active && <Check className="h-3.5 w-3.5 shrink-0 text-[#73BCDD]" />}
                </button>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}

export function Sidebar({ user, viewMode, clinics, activeClinic, superAdmin }: SidebarProps) {
  const pathname = usePathname()
  const isAgency = viewMode === 'director'
  const nav = isAgency
    ? agencyNav
    : user.role === 'Admin' ? adminNav : user.role === 'Provider' ? providerNav : staffNav
  const [showVideo, setShowVideo] = useState(false)
  const [showProfile, setShowProfile] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)

  // Close the mobile drawer whenever the route changes.
  useEffect(() => { setMobileOpen(false) }, [pathname])

  async function handleLogout() {
    try { await fetch('/api/auth/logout', { method: 'POST' }) } catch { /* ignore */ }
    window.location.href = '/login'
  }

  return (
    <>
      {/* Mobile top bar with hamburger (hidden on desktop) */}
      <div className="lg:hidden fixed top-0 inset-x-0 z-40 flex items-center gap-3 h-14 border-b border-gray-100 bg-white px-4">
        <button
          onClick={() => setMobileOpen(true)}
          aria-label="Open menu"
          className="rounded-lg p-1.5 text-gray-600 hover:bg-gray-100"
        >
          <Menu className="h-5 w-5" />
        </button>
        <BrandLogo size={28} />
        <p className="truncate text-sm font-bold text-[#141414]">{activeClinic?.name || 'Simply SaaS'}</p>
      </div>

      {/* Backdrop when the drawer is open on mobile */}
      {mobileOpen && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-black/40"
          onClick={() => setMobileOpen(false)}
          aria-hidden
        />
      )}

    <aside className={cn(
      'flex h-screen w-60 flex-col border-r border-gray-100 bg-white',
      // Off-canvas drawer on mobile; static column on desktop.
      'fixed inset-y-0 left-0 z-50 transform transition-transform duration-200 lg:static lg:z-auto lg:translate-x-0',
      mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
    )}>
      {/* Brand / clinic */}
      <div className="flex items-center gap-2.5 px-4 py-4 border-b border-gray-100">
        <BrandLogo size={34} />
        {superAdmin ? (
          <SuperAdminSwitcher clinics={clinics} activeClinic={activeClinic} viewMode={viewMode} />
        ) : (
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold text-[#141414]">{activeClinic?.name || 'Simply SaaS'}</p>
            <p className="text-xs text-gray-400">{user.role}</p>
          </div>
        )}
        {/* Close drawer (mobile only) */}
        <button
          onClick={() => setMobileOpen(false)}
          aria-label="Close menu"
          className="lg:hidden shrink-0 rounded-lg p-1.5 text-gray-500 hover:bg-gray-100"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-0.5 px-3 py-4 overflow-y-auto">
        {isAgency && (
          <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-gray-400">Super-Admin</p>
        )}
        {nav.map((item) => {
          // /director is a prefix of its sub-pages, so it must match exactly.
          const exactOnly = item.href === '/dashboard' || item.href === '/director'
          const active = pathname === item.href || (!exactOnly && pathname.startsWith(item.href))
          return (
            <Link
              key={item.href}
              href={item.href}
              data-tour-step
              data-tour-title={item.label}
              data-tour-desc={TAB_DESC[item.href] || ''}
              className={cn(
                'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
                active ? 'bg-[#73BCDD]/10 text-[#2a779b] font-semibold' : 'text-gray-500 hover:bg-gray-50 hover:text-[#141414]'
              )}
            >
              <item.icon className={cn('h-4 w-4 shrink-0', active ? 'text-[#73BCDD]' : '')} />
              {item.label}
            </Link>
          )
        })}
      </nav>

      {/* Settings — pinned to the bottom (Admin only, includes Staff) */}
      {!isAgency && user.role === 'Admin' && (
        <div className="px-3 pb-1">
          <Link
            href="/settings"
            className={cn(
              'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
              pathname.startsWith('/settings') ? 'bg-[#73BCDD]/10 text-[#2a779b] font-semibold' : 'text-gray-500 hover:bg-gray-50 hover:text-[#141414]'
            )}
          >
            <Settings className={cn('h-4 w-4 shrink-0', pathname.startsWith('/settings') ? 'text-[#73BCDD]' : '')} />
            Settings
          </Link>
        </div>
      )}

      {/* Video walkthrough — always available */}
      <div className="px-3 pb-1">
        <button
          onClick={() => setShowVideo(true)}
          className="flex w-full items-center gap-3 rounded-lg border border-[#73BCDD]/30 bg-[#73BCDD]/5 px-3 py-2.5 text-sm font-medium text-[#2a779b] transition-colors hover:bg-[#73BCDD]/10"
        >
          <PlayCircle className="h-4 w-4 shrink-0 text-[#73BCDD]" />
          Video Walkthrough
        </button>
      </div>
      {showVideo && <VideoWalkthroughModal onClose={() => setShowVideo(false)} />}

      {/* User */}
      <div className="border-t border-gray-100 p-3">
        <button
          onClick={() => setShowProfile(true)}
          title="Edit my profile"
          className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-gray-50 transition-colors"
        >
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#73BCDD] text-sm font-bold text-white shrink-0">
            {(user.full_name || user.email).slice(0, 2).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-[#141414]">{user.full_name || 'User'}</p>
            <p className="truncate text-xs text-gray-400">{user.email}</p>
          </div>
        </button>
        {showProfile && <ProfileModal onClose={() => setShowProfile(false)} />}
        <button
          onClick={handleLogout}
          className="mt-1 flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-gray-400 hover:bg-gray-50 hover:text-[#141414] transition-colors"
        >
          <LogOut className="h-4 w-4" />
          Sign out
        </button>
      </div>
    </aside>
    </>
  )
}
