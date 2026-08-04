'use client'
import { useEffect, useState } from 'react'
import { Sidebar, type NavPosition } from './Sidebar'
import type { UserProfile } from '@/types'
import type { Clinic, ViewMode } from '@/lib/clinics/context'

// Arranges the navigation around the content: docked left (default), top,
// right, or bottom on desktop. The preference persists per browser.
const STORAGE_KEY = 'ss_nav_position'

interface NavShellProps {
  user: UserProfile
  viewMode: ViewMode
  clinics: Clinic[]
  activeClinic: Clinic | null
  superAdmin?: boolean
  features: Record<string, boolean>
  children: React.ReactNode
}

const CONTAINER: Record<NavPosition, string> = {
  left: 'flex h-screen',
  right: 'flex h-screen flex-row-reverse',
  top: 'flex h-screen flex-col',
  bottom: 'flex h-screen flex-col-reverse',
}

export function NavShell({ children, ...nav }: NavShellProps) {
  const [position, setPosition] = useState<NavPosition>('left')

  useEffect(() => {
    const stored = localStorage.getItem(STORAGE_KEY) as NavPosition | null
    if (stored && ['left', 'right', 'top', 'bottom'].includes(stored)) setPosition(stored)
  }, [])

  function move(next: NavPosition) {
    setPosition(next)
    try { localStorage.setItem(STORAGE_KEY, next) } catch { /* ignore */ }
  }

  return (
    <div className={`${CONTAINER[position]} bg-[#fafafa]`}>
      <Sidebar {...nav} position={position} onMove={move} />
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
