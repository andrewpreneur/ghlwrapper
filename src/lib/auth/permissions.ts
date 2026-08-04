// ============================================================
// Role-based access control. A single source of truth for which roles may
// reach which areas of the app — used to gate navigation AND to enforce access
// server-side (direct-URL protection) in the protected layout.
// ============================================================

export type Role = 'Admin' | 'Provider' | 'Staff'
export const ROLES: Role[] = ['Admin', 'Provider', 'Staff']

export interface ModuleAccess {
  key: string
  label: string
  prefix: string
  roles: Role[]
}

// Order matters: more specific prefixes should precede general ones.
export const MODULES: ModuleAccess[] = [
  { key: 'director',      label: 'Director Dashboard', prefix: '/director',      roles: ['Admin'] },
  { key: 'reports',       label: 'Reports',            prefix: '/reports',       roles: ['Admin'] },
  { key: 'payments',      label: 'Payments',           prefix: '/payments',      roles: ['Admin', 'Provider', 'Staff'] },
  { key: 'products',      label: 'Products',           prefix: '/products',      roles: ['Admin', 'Staff'] },
  { key: 'automation',    label: 'Automation',         prefix: '/automation',    roles: ['Admin'] },
  { key: 'users',         label: 'User Management',    prefix: '/users',         roles: ['Admin'] },
  { key: 'settings',      label: 'Settings',           prefix: '/settings',      roles: ['Admin'] },
  { key: 'conversations', label: 'Conversations',      prefix: '/conversations', roles: ['Admin', 'Provider', 'Staff'] },
  { key: 'opportunities', label: 'Opportunities',      prefix: '/opportunities', roles: ['Admin', 'Provider', 'Staff'] },
  { key: 'calendar',      label: 'Calendar',           prefix: '/calendar',      roles: ['Admin', 'Provider', 'Staff'] },
  { key: 'contacts',      label: 'Contacts',           prefix: '/contacts',      roles: ['Admin', 'Provider', 'Staff'] },
  { key: 'dashboard',     label: 'Dashboard',          prefix: '/dashboard',     roles: ['Admin', 'Provider', 'Staff'] },
]

/** Can this role reach this pathname? Unlisted paths are allowed by default. */
export function canAccess(role: string | undefined | null, pathname: string): boolean {
  const mod = MODULES.find((m) => pathname === m.prefix || pathname.startsWith(m.prefix + '/') || pathname.startsWith(m.prefix))
  if (!mod) return true
  return !!role && mod.roles.includes(role as Role)
}

/** The modules a role can access (for showing "what this role grants" in the UI). */
export function modulesForRole(role: string | undefined | null): ModuleAccess[] {
  return MODULES.filter((m) => !!role && m.roles.includes(role as Role))
}
