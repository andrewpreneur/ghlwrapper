'use client'
import Link from 'next/link'
import { useState, useEffect } from 'react'
import { usePathname } from 'next/navigation'
import { motion } from 'motion/react'
import {
  LayoutDashboard, Users, Calendar, Package,
  Settings, LogOut, UserCog, ChevronsUpDown, Check, Building2, Network,
  BarChart3, PlayCircle, Menu, X, CreditCard, MessageSquare, Target, Workflow,
  PanelLeft, PanelTop, PanelRight, PanelBottom, Move,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { UserProfile } from '@/types'
import { BrandLogo } from './BrandLogo'
import type { Clinic, ViewMode } from '@/lib/clinics/context'
import { toast } from 'sonner'
import { VideoWalkthroughModal } from '@/components/onboarding/VideoWalkthroughModal'
import { ProfileModal } from '@/components/account/ProfileModal'

export type NavPosition = 'left' | 'right' | 'top' | 'bottom'

// One-line explanations used by the first-run guided tour (keyed by route).
const TAB_DESC: Record<string, string> = {
  '/dashboard': 'Your home base — today’s appointments, new contacts, and key stats at a glance.',
  '/contacts': 'Create and find contacts. “New Contact” adds them here and to your CRM automatically.',
  '/conversations': 'SMS, email, and social threads with your contacts — read and reply without leaving the app.',
  '/calendar': 'Book appointments, manage your calendars, and check contacts in when they arrive.',
  '/opportunities': 'Your sales pipelines — drag deals between stages and track values.',
  '/payments': 'Invoices, orders, transactions, subscriptions, and coupons — synced from your CRM.',
  '/products': 'Your product catalog, synced from the CRM.',
  '/automation': 'CRM workflows and form submissions — trigger automations with tags.',
  '/reports': 'Appointments, new contacts, and revenue — with CSV export.',
  '/users': 'Add teammates, set roles, reset passwords, and manage access.',
  '/settings': 'Connect your CRM, toggle features, and manage workspace preferences.',
}

// Module feature key per route — routes without a key are always visible.
const FEATURE_KEY: Record<string, string> = {
  '/conversations': 'conversations',
  '/opportunities': 'opportunities',
  '/calendar': 'calendar',
  '/payments': 'payments',
  '/products': 'products',
  '/automation': 'automation',
  '/reports': 'reports',
}

interface SidebarProps {
  user: UserProfile
  viewMode: ViewMode
  clinics: Clinic[]
  activeClinic: Clinic | null
  superAdmin?: boolean
  features?: Record<string, boolean>
  position?: NavPosition
  onMove?: (next: NavPosition) => void
}

// Agency view navigation.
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

// Agency/location switcher. Lets the platform owner jump into the
// agency view or into a specific location's context.
function SuperAdminSwitcher({ clinics, activeClinic, viewMode, compact }: { clinics: Clinic[]; activeClinic: Clinic | null; viewMode: ViewMode; compact?: boolean }) {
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
      // Enter location view for the chosen location.
      await fetch('/api/settings/view-mode', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'clinic' }) })
      await fetch('/api/clinics/switch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clinic_id: id }) })
      window.location.href = '/dashboard'
    } catch { toast.error('Could not switch location'); setBusy(false) }
  }

  return (
    <div className={cn('relative min-w-0', compact ? 'w-48' : 'flex-1')}>
      <button onClick={() => setOpen((v) => !v)} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-gray-50 transition-colors">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold text-[#0a0a0a]">{isAgency ? 'Agency View' : (activeClinic?.name || 'Select location')}</p>
          <p className="text-[11px] font-medium text-gray-500">{isAgency ? 'All locations' : 'Location'}</p>
        </div>
        <ChevronsUpDown className="h-4 w-4 shrink-0 text-gray-400" />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute left-0 right-0 top-full z-20 mt-1 max-h-80 min-w-56 overflow-y-auto rounded-xl border border-gray-200 bg-white py-1 shadow-lg">
            <button onClick={enterAgency} disabled={busy} className={cn('flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm hover:bg-gray-50', isAgency ? 'text-[#0a0a0a] font-semibold' : 'text-gray-700')}>
              <Network className="h-4 w-4 shrink-0 text-gray-500" />
              <span className="flex-1">Agency View</span>
              {isAgency && <Check className="h-3.5 w-3.5 text-gray-900" />}
            </button>
            <p className="px-3 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-gray-400">Locations</p>
            {clinics.map((c) => {
              const active = !isAgency && c.id === activeClinic?.id
              return (
                <button key={c.id} onClick={() => enterLocation(c.id)} disabled={busy}
                  className={cn('flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm hover:bg-gray-50', active ? 'text-[#0a0a0a] font-semibold' : 'text-gray-700')}>
                  <Building2 className={cn('h-4 w-4 shrink-0', active ? 'text-gray-900' : 'text-gray-300')} />
                  <span className="min-w-0 flex-1 truncate">
                    {c.name}
                    {c.is_primary && <span className="ml-1.5 text-[10px] text-gray-400">· primary</span>}
                    {c.city && <span className="block text-[11px] text-gray-400">{c.city}{c.state ? `, ${c.state}` : ''}</span>}
                  </span>
                  {active && <Check className="h-3.5 w-3.5 shrink-0 text-gray-900" />}
                </button>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}

// Small popover with four dock targets for the navigation.
function NavMover({ position, onMove }: { position: NavPosition; onMove: (p: NavPosition) => void }) {
  const [open, setOpen] = useState(false)
  const options: { pos: NavPosition; icon: typeof PanelLeft; label: string }[] = [
    { pos: 'left', icon: PanelLeft, label: 'Dock left' },
    { pos: 'top', icon: PanelTop, label: 'Dock top' },
    { pos: 'right', icon: PanelRight, label: 'Dock right' },
    { pos: 'bottom', icon: PanelBottom, label: 'Dock bottom' },
  ]
  return (
    <div className="relative hidden lg:block">
      <button
        onClick={() => setOpen((v) => !v)}
        title="Move navigation"
        aria-label="Move navigation"
        className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700"
      >
        <Move className="h-4 w-4" />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute right-0 z-20 mt-1 flex gap-1 rounded-xl border border-gray-200 bg-white p-1.5 shadow-lg">
            {options.map((o) => (
              <button
                key={o.pos}
                onClick={() => { onMove(o.pos); setOpen(false) }}
                title={o.label}
                aria-label={o.label}
                className={cn(
                  'rounded-lg p-2 transition-colors',
                  position === o.pos ? 'bg-gray-900 text-white' : 'text-gray-500 hover:bg-gray-100 hover:text-gray-900'
                )}
              >
                <o.icon className="h-4 w-4" />
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

export function Sidebar({ user, viewMode, clinics, activeClinic, superAdmin, features = {}, position = 'left', onMove }: SidebarProps) {
  const pathname = usePathname()
  const isAgency = viewMode === 'director'
  const baseNav = isAgency
    ? agencyNav
    : user.role === 'Admin' ? adminNav : user.role === 'Provider' ? providerNav : staffNav
  // Hide feature-disabled modules (missing key = enabled).
  const nav = baseNav.filter((item) => {
    const key = FEATURE_KEY[item.href]
    return !key || features[key] !== false
  })
  const [showVideo, setShowVideo] = useState(false)
  const [showProfile, setShowProfile] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)

  // Close the mobile drawer whenever the route changes.
  useEffect(() => { setMobileOpen(false) }, [pathname])

  async function handleLogout() {
    try { await fetch('/api/auth/logout', { method: 'POST' }) } catch { /* ignore */ }
    window.location.href = '/login'
  }

  const isActive = (href: string) => {
    const exactOnly = href === '/dashboard' || href === '/director'
    return pathname === href || (!exactOnly && pathname.startsWith(href))
  }

  const horizontal = position === 'top' || position === 'bottom'

  const navLink = (item: { href: string; icon: typeof LayoutDashboard; label: string }, layoutId: string, compact = false) => {
    const active = isActive(item.href)
    return (
      <Link
        key={item.href}
        href={item.href}
        data-tour-step
        data-tour-title={item.label}
        data-tour-desc={TAB_DESC[item.href] || ''}
        className={cn(
          'relative flex items-center gap-3 rounded-lg text-sm font-medium transition-all',
          compact ? 'px-3 py-2 shrink-0' : 'px-3 py-2.5',
          active ? 'text-white' : 'text-gray-500 hover:bg-gray-100 hover:text-[#0a0a0a]'
        )}
      >
        {active && (
          <motion.span
            layoutId={layoutId}
            className="absolute inset-0 rounded-lg bg-gray-900 shadow-[0_2px_8px_rgba(0,0,0,0.25)]"
            transition={{ type: 'spring', stiffness: 420, damping: 34 }}
          />
        )}
        <item.icon className={cn('relative z-10 h-4 w-4 shrink-0', active ? 'text-white' : '')} />
        <span className="relative z-10 whitespace-nowrap">{item.label}</span>
      </Link>
    )
  }

  // ── Horizontal bar (top / bottom docking, desktop only) ────────────────────
  if (horizontal) {
    return (
      <>
        {/* Mobile keeps the standard top bar + drawer regardless of docking */}
        <MobileBar activeClinic={activeClinic} setMobileOpen={setMobileOpen} />
        {mobileOpen && (
          <MobileDrawer
            nav={nav}
            navLink={navLink}
            user={user}
            isAgency={isAgency}
            onClose={() => setMobileOpen(false)}
            handleLogout={handleLogout}
            showSettings={!isAgency && user.role === 'Admin'}
          />
        )}

        <div className={cn(
          'hidden lg:flex items-center gap-2 bg-white px-4 py-2',
          position === 'top' ? 'border-b border-gray-200' : 'border-t border-gray-200'
        )}>
          <BrandLogo size={30} />
          {superAdmin ? (
            <SuperAdminSwitcher clinics={clinics} activeClinic={activeClinic} viewMode={viewMode} compact />
          ) : (
            <p className="max-w-40 truncate text-sm font-bold text-[#0a0a0a]">{activeClinic?.name || 'Simply SaaS'}</p>
          )}
          <nav className="flex flex-1 items-center gap-1 overflow-x-auto px-2">
            {nav.map((item) => navLink(item, 'nav-active-h', true))}
            {!isAgency && user.role === 'Admin' && navLink({ href: '/settings', icon: Settings, label: 'Settings' }, 'nav-active-h', true)}
          </nav>
          {onMove && <NavMover position={position} onMove={onMove} />}
          <button
            onClick={() => setShowProfile(true)}
            title="Edit my profile"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-gray-900 text-xs font-bold text-white shrink-0"
          >
            {(user.full_name || user.email).slice(0, 2).toUpperCase()}
          </button>
          <button onClick={handleLogout} title="Sign out" className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-900">
            <LogOut className="h-4 w-4" />
          </button>
        </div>
        {showProfile && <ProfileModal onClose={() => setShowProfile(false)} />}
        {showVideo && <VideoWalkthroughModal onClose={() => setShowVideo(false)} />}
      </>
    )
  }

  // ── Vertical column (left / right docking) ─────────────────────────────────
  return (
    <>
      <MobileBar activeClinic={activeClinic} setMobileOpen={setMobileOpen} />

      {/* Backdrop when the drawer is open on mobile */}
      {mobileOpen && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-black/40"
          onClick={() => setMobileOpen(false)}
          aria-hidden
        />
      )}

    <aside className={cn(
      'flex h-screen w-60 flex-col bg-white',
      position === 'right' ? 'lg:border-l lg:border-r-0 lg:border-gray-200' : 'lg:border-r lg:border-gray-200',
      // Off-canvas drawer on mobile; static column on desktop.
      'fixed inset-y-0 left-0 z-50 border-r border-gray-200 transform transition-transform duration-200 lg:static lg:z-auto lg:translate-x-0',
      mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
    )}>
      {/* Brand / location */}
      <div className="flex items-center gap-2.5 px-4 py-4 border-b border-gray-100">
        <BrandLogo size={34} />
        {superAdmin ? (
          <SuperAdminSwitcher clinics={clinics} activeClinic={activeClinic} viewMode={viewMode} />
        ) : (
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold text-[#0a0a0a]">{activeClinic?.name || 'Simply SaaS'}</p>
            <p className="text-xs text-gray-400">{user.role}</p>
          </div>
        )}
        {onMove && <NavMover position={position} onMove={onMove} />}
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
          <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-gray-400">Agency</p>
        )}
        {nav.map((item) => navLink(item, 'nav-active-v'))}
      </nav>

      {/* Settings — pinned to the bottom (Admin only, includes Team) */}
      {!isAgency && user.role === 'Admin' && (
        <div className="px-3 pb-1">
          {navLink({ href: '/settings', icon: Settings, label: 'Settings' }, 'nav-active-v')}
        </div>
      )}

      {/* Video walkthrough — always available */}
      <div className="px-3 pb-1">
        <button
          onClick={() => setShowVideo(true)}
          className="flex w-full items-center gap-3 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-100"
        >
          <PlayCircle className="h-4 w-4 shrink-0 text-gray-500" />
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
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-gray-900 text-sm font-bold text-white shrink-0">
            {(user.full_name || user.email).slice(0, 2).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-[#0a0a0a]">{user.full_name || 'User'}</p>
            <p className="truncate text-xs text-gray-400">{user.email}</p>
          </div>
        </button>
        {showProfile && <ProfileModal onClose={() => setShowProfile(false)} />}
        <button
          onClick={handleLogout}
          className="mt-1 flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-gray-400 hover:bg-gray-50 hover:text-[#0a0a0a] transition-colors"
        >
          <LogOut className="h-4 w-4" />
          Sign out
        </button>
      </div>
    </aside>
    </>
  )
}

// Fixed mobile top bar with hamburger (hidden on desktop).
function MobileBar({ activeClinic, setMobileOpen }: {
  activeClinic: Clinic | null
  setMobileOpen: (v: boolean) => void
}) {
  return (
    <div className="lg:hidden fixed top-0 inset-x-0 z-40 flex items-center gap-3 h-14 border-b border-gray-100 bg-white px-4">
      <button
        onClick={() => setMobileOpen(true)}
        aria-label="Open menu"
        className="rounded-lg p-1.5 text-gray-600 hover:bg-gray-100"
      >
        <Menu className="h-5 w-5" />
      </button>
      <BrandLogo size={28} />
      <p className="truncate text-sm font-bold text-[#0a0a0a]">{activeClinic?.name || 'Simply SaaS'}</p>
    </div>
  )
}

// Mobile drawer used when the desktop nav is docked top/bottom.
function MobileDrawer({ nav, navLink, user, isAgency, onClose, handleLogout, showSettings }: {
  nav: { href: string; icon: typeof LayoutDashboard; label: string }[]
  navLink: (item: { href: string; icon: typeof LayoutDashboard; label: string }, layoutId: string, compact?: boolean) => React.ReactNode
  user: UserProfile
  isAgency: boolean
  onClose: () => void
  handleLogout: () => void
  showSettings: boolean
}) {
  return (
    <>
      <div className="lg:hidden fixed inset-0 z-40 bg-black/40" onClick={onClose} aria-hidden />
      <aside className="lg:hidden fixed inset-y-0 left-0 z-50 flex w-60 flex-col border-r border-gray-200 bg-white">
        <div className="flex items-center justify-between px-4 py-4 border-b border-gray-100">
          <BrandLogo size={30} />
          <button onClick={onClose} aria-label="Close menu" className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100">
            <X className="h-5 w-5" />
          </button>
        </div>
        <nav className="flex-1 space-y-0.5 px-3 py-4 overflow-y-auto">
          {isAgency && (
            <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-gray-400">Agency</p>
          )}
          {nav.map((item) => navLink(item, 'nav-active-m'))}
          {showSettings && navLink({ href: '/settings', icon: Settings, label: 'Settings' }, 'nav-active-m')}
        </nav>
        <div className="border-t border-gray-100 p-3">
          <p className="truncate px-3 pb-2 text-xs text-gray-400">{user.email}</p>
          <button
            onClick={handleLogout}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-gray-400 hover:bg-gray-50 hover:text-[#0a0a0a] transition-colors"
          >
            <LogOut className="h-4 w-4" />
            Sign out
          </button>
        </div>
      </aside>
    </>
  )
}
