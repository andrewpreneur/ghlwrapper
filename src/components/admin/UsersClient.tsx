'use client'
import { useState, useEffect } from 'react'
import { UserProfile } from '@/types'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Plus, Search, X, ShieldCheck, Copy, KeyRound, Check, Trash2, RotateCcw, Upload, Pencil } from 'lucide-react'
import { formatDate } from '@/lib/utils'
import { toast } from 'sonner'
import { ROLES, modulesForRole } from '@/lib/auth/permissions'

interface Clinic { id: string; name: string }

interface Props {
  users: UserProfile[]
  clinics?: Clinic[]
}

type ManagedUser = UserProfile & { is_active?: boolean }

export function UsersClient({ users: initial, clinics = [] }: Props) {
  const [users, setUsers] = useState<ManagedUser[]>(initial as ManagedUser[])
  const [search, setSearch] = useState('')
  const [showInvite, setShowInvite] = useState(false)
  const [showBulk, setShowBulk] = useState(false)
  const [pwUser, setPwUser] = useState<ManagedUser | null>(null)
  const [editUser, setEditUser] = useState<ManagedUser | null>(null)
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const filtered = users.filter((u) =>
    !search ||
    u.full_name?.toLowerCase().includes(search.toLowerCase()) ||
    u.email.toLowerCase().includes(search.toLowerCase())
  )

  async function setActive(userId: string, is_active: boolean) {
    setBusy(userId)
    const prev = users
    setUsers((us) => us.map((u) => (u.id === userId ? { ...u, is_active } : u)))
    try {
      const r = await fetch(`/api/users/${userId}`, {
        method: is_active ? 'PATCH' : 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: is_active ? JSON.stringify({ is_active: true }) : undefined,
      })
      if (!r.ok) throw new Error((await r.json()).error)
      toast.success(is_active ? 'User reactivated' : 'User removed (deactivated)')
    } catch (e) {
      setUsers(prev)
      toast.error((e as Error).message || 'Could not update user')
    } finally {
      setBusy(null)
      setConfirmRemove(null)
    }
  }

  async function changeClinic(userId: string, clinic_id: string) {
    const prev = users
    setUsers((us) => us.map((u) => (u.id === userId ? { ...u, practice_id: clinic_id || null } as UserProfile : u)))
    try {
      const r = await fetch(`/api/users/${userId}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clinic_id: clinic_id || null }),
      })
      if (!r.ok) throw new Error((await r.json()).error)
      toast.success('Location updated — user will re-login into it')
    } catch (e) { setUsers(prev); toast.error((e as Error).message || 'Could not update location') }
  }

  async function changeRole(userId: string, role: string) {
    const prev = users
    setUsers((us) => us.map((u) => (u.id === userId ? { ...u, role } as UserProfile : u)))
    try {
      const r = await fetch(`/api/users/${userId}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role }),
      })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error)
      toast.success(`Role updated to ${role}`)
    } catch (e) {
      setUsers(prev)
      toast.error((e as Error).message || 'Could not change role')
    }
  }

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Users</h1>
          <p className="text-sm text-gray-500">{users.length} team members</p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => setShowBulk(true)}>
            <Upload className="h-4 w-4" /> Bulk Add
          </Button>
          <Button size="sm" onClick={() => setShowInvite(true)}>
            <Plus className="h-4 w-4" /> Invite User
          </Button>
        </div>
      </div>

      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
        <Input placeholder="Search users..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" />
      </div>

      <div className="bg-white rounded-xl border border-gray-200 overflow-x-auto">
        <table className="w-full min-w-[640px]">
          <thead>
            <tr className="bg-gray-50 border-b border-gray-100">
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Name</th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Email</th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Role</th>
              {clinics.length > 0 && <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Location</th>}
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase hidden md:table-cell">Joined</th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Status</th>
              <th className="text-right px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {filtered.map((user) => {
              const inactive = user.is_active === false
              return (
              <tr key={user.id} className={`hover:bg-gray-50 ${inactive ? 'opacity-60' : ''}`}>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <div className="h-8 w-8 rounded-full bg-blue-100 flex items-center justify-center text-xs font-bold text-blue-600">
                      {(user.full_name || user.email).slice(0, 2).toUpperCase()}
                    </div>
                    <span className="text-sm font-medium text-gray-900">{user.full_name || '—'}</span>
                  </div>
                </td>
                <td className="px-4 py-3 text-sm text-gray-600">{user.email}</td>
                <td className="px-4 py-3">
                  <select
                    value={user.role}
                    onChange={(e) => changeRole(user.id, e.target.value)}
                    className="rounded-md border border-gray-200 bg-white px-2 py-1 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
                  </select>
                </td>
                {clinics.length > 0 && (
                  <td className="px-4 py-3">
                    <select
                      value={(user as { practice_id?: string | null }).practice_id || ''}
                      onChange={(e) => changeClinic(user.id, e.target.value)}
                      className="rounded-md border border-gray-200 bg-white px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                      title="The location this user logs into"
                    >
                      <option value="">— None —</option>
                      {clinics.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </td>
                )}
                <td className="px-4 py-3 text-sm text-gray-500 hidden md:table-cell">
                  {formatDate(user.created_at)}
                </td>
                <td className="px-4 py-3">
                  <Badge variant={inactive ? 'secondary' : 'success'}>{inactive ? 'Inactive' : 'Active'}</Badge>
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center justify-end gap-1">
                    <button
                      onClick={() => setEditUser(user)}
                      title="Edit name / email / phone"
                      className="inline-flex items-center gap-1 rounded-md border border-gray-200 px-2 py-1 text-xs font-medium text-gray-600 hover:bg-gray-50"
                    >
                      <Pencil className="h-3.5 w-3.5" /> Edit
                    </button>
                    <button
                      onClick={() => setPwUser(user)}
                      title="Set a new password"
                      className="inline-flex items-center gap-1 rounded-md border border-gray-200 px-2 py-1 text-xs font-medium text-gray-600 hover:bg-gray-50"
                    >
                      <KeyRound className="h-3.5 w-3.5" /> Password
                    </button>
                    {inactive ? (
                      <button
                        onClick={() => setActive(user.id, true)}
                        disabled={busy === user.id}
                        title="Reactivate this user"
                        className="inline-flex items-center gap-1 rounded-md border border-green-200 px-2 py-1 text-xs font-medium text-green-700 hover:bg-green-50 disabled:opacity-50"
                      >
                        <RotateCcw className="h-3.5 w-3.5" /> Reactivate
                      </button>
                    ) : confirmRemove === user.id ? (
                      <>
                        <button
                          onClick={() => setActive(user.id, false)}
                          disabled={busy === user.id}
                          className="inline-flex items-center rounded-md bg-red-600 px-2 py-1 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50"
                        >
                          {busy === user.id ? 'Removing…' : 'Confirm'}
                        </button>
                        <button
                          onClick={() => setConfirmRemove(null)}
                          className="inline-flex items-center rounded-md border border-gray-200 px-2 py-1 text-xs font-medium text-gray-600 hover:bg-gray-50"
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button
                        onClick={() => setConfirmRemove(user.id)}
                        title="Remove (deactivate) this user"
                        className="inline-flex items-center gap-1 rounded-md border border-red-200 px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Remove
                      </button>
                    )}
                  </div>
                </td>
              </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {showInvite && (
        <InviteModal clinics={clinics} onClose={() => setShowInvite(false)} onDone={() => window.location.reload()} />
      )}

      {showBulk && (
        <BulkInviteModal clinics={clinics} onClose={() => setShowBulk(false)} />
      )}

      {pwUser && (
        <PasswordModal user={pwUser} onClose={() => setPwUser(null)} />
      )}

      {editUser && (
        <EditUserModal user={editUser} clinics={clinics} onClose={() => setEditUser(null)} onSaved={() => window.location.reload()} />
      )}
    </div>
  )
}

function EditUserModal({ user, clinics, onClose, onSaved }: { user: ManagedUser; clinics: Clinic[]; onClose: () => void; onSaved: () => void }) {
  const u = user as ManagedUser & { phone?: string; practice_id?: string | null }
  const [form, setForm] = useState({ full_name: u.full_name || '', email: u.email || '', phone: u.phone || '', clinic_id: u.practice_id || '' })
  const [saving, setSaving] = useState(false)
  const [locAccess, setLocAccess] = useState<string[] | null>(null) // super-admin location scope
  const [showAccess, setShowAccess] = useState(false)

  function set(k: string, v: string) { setForm((f) => ({ ...f, [k]: v })) }

  // Load this user's super-admin location access (403 for non-super-admin viewers).
  useEffect(() => {
    fetch(`/api/users/${user.id}/locations`).then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (d?.clinic_ids) { setLocAccess(d.clinic_ids); setShowAccess(true) }
    }).catch(() => {})
  }, [user.id])

  function toggleLoc(id: string) {
    setLocAccess((prev) => {
      const cur = prev || []
      return cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]
    })
  }

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    try {
      const r = await fetch(`/api/users/${user.id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form),
      })
      if (!r.ok) throw new Error((await r.json()).error || 'Could not save')
      if (locAccess) {
        await fetch(`/api/users/${user.id}/locations`, {
          method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clinic_ids: locAccess }),
        }).catch(() => {})
      }
      toast.success('User updated')
      onSaved()
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-gray-100 p-6">
          <h2 className="text-lg font-semibold">Edit User</h2>
          <button onClick={onClose}><X className="h-5 w-5 text-gray-400" /></button>
        </div>
        <form onSubmit={save} className="space-y-4 p-6">
          <div><Label>Full Name</Label><Input value={form.full_name} onChange={(e) => set('full_name', e.target.value)} className="mt-1" /></div>
          <div><Label>Email</Label><Input type="email" value={form.email} onChange={(e) => set('email', e.target.value)} className="mt-1" /></div>
          <div><Label>Phone</Label><Input value={form.phone} onChange={(e) => set('phone', e.target.value)} className="mt-1" placeholder="(555) 000-0000" /></div>
          <div>
            <Label>Location</Label>
            <select
              value={form.clinic_id}
              onChange={(e) => set('clinic_id', e.target.value)}
              className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">— No location —</option>
              {clinics.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <p className="mt-1 text-xs text-gray-400">The user logs into this location. Changing it signs them out so they re-enter the right one.</p>
          </div>
          {showAccess && clinics.length > 0 && (
            <div>
              <Label>Super-Admin location access</Label>
              <p className="text-xs text-gray-400 mb-1.5">Which locations this super admin can see. Leave all unchecked = access to every location.</p>
              <div className="max-h-40 overflow-y-auto rounded-lg border border-gray-200 divide-y divide-gray-50">
                {clinics.map((c) => (
                  <label key={c.id} className="flex items-center gap-2.5 px-3 py-2 text-sm cursor-pointer hover:bg-gray-50">
                    <input type="checkbox" checked={(locAccess || []).includes(c.id)} onChange={() => toggleLoc(c.id)} className="h-4 w-4 rounded text-blue-600" />
                    <span className="text-gray-800">{c.name}</span>
                  </label>
                ))}
              </div>
            </div>
          )}
          <div className="flex gap-3 pt-1">
            <Button type="button" variant="outline" onClick={onClose} className="flex-1">Cancel</Button>
            <Button type="submit" disabled={saving} className="flex-1">{saving ? 'Saving…' : 'Save'}</Button>
          </div>
        </form>
      </div>
    </div>
  )
}

function BulkInviteModal({ clinics, onClose }: { clinics: Clinic[]; onClose: () => void }) {
  const [raw, setRaw] = useState('')
  const [clinicId, setClinicId] = useState(clinics[0]?.id || '')
  const [role, setRole] = useState('Staff')
  const [sending, setSending] = useState(false)
  const [result, setResult] = useState<{ created: number; total: number; existing: string[]; errors: { email: string; error: string }[]; webhook_failed: string[]; skipped: string[]; clinic: string | null } | null>(null)

  // Live count of detected email addresses for the button label.
  const detected = (raw.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) || [])
  const uniqueCount = new Set(detected.map((e) => e.toLowerCase())).size

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (uniqueCount === 0) { toast.error('Paste at least one email address'); return }
    setSending(true)
    try {
      const res = await fetch('/api/users/bulk-invite', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ raw, clinic_id: clinicId || undefined, role }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Bulk invite failed')
      setResult(data)
      toast.success(`Added ${data.created} ${data.created === 1 ? 'user' : 'users'}`)
    } catch (err) {
      toast.error((err as Error).message || 'Bulk invite failed')
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl w-full max-w-lg shadow-2xl">
        <div className="flex items-center justify-between p-6 border-b border-gray-100">
          <h2 className="text-lg font-semibold">{result ? 'Invites Sent' : 'Bulk Add Users'}</h2>
          <button onClick={onClose}><X className="h-5 w-5 text-gray-400" /></button>
        </div>

        {result ? (
          <div className="p-6 space-y-4">
            <div className="rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-800">
              Added <span className="font-bold">{result.created}</span> of {result.total} user{result.total === 1 ? '' : 's'} to Simply SaaS
              {result.clinic ? <> in <span className="font-medium">{result.clinic}</span></> : null}, and sent each to your CRM invite workflow.
            </div>
            {result.existing.length > 0 && (
              <div className="rounded-lg border border-gray-200 bg-gray-50 p-3 text-xs text-gray-600">
                <p className="font-semibold mb-1">Already in Simply SaaS — skipped ({result.existing.length}):</p>
                <p className="break-words">{result.existing.join(', ')}</p>
              </div>
            )}
            {result.errors.length > 0 && (
              <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                <p className="font-semibold mb-1">Errors ({result.errors.length}):</p>
                <p className="break-words">{result.errors.map((e) => `${e.email} (${e.error})`).join('; ')}</p>
              </div>
            )}
            {result.webhook_failed.length > 0 && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                <p className="font-semibold mb-1">Created, but CRM invite didn’t fire ({result.webhook_failed.length}):</p>
                <p className="break-words">{result.webhook_failed.join(', ')}</p>
              </div>
            )}
            {result.skipped.length > 0 && (
              <div className="rounded-lg border border-gray-200 bg-gray-50 p-3 text-xs text-gray-600">
                <p className="font-semibold mb-1">No valid email — skipped ({result.skipped.length}):</p>
                <p className="break-words">{result.skipped.join(' · ')}</p>
              </div>
            )}
            <Button onClick={() => window.location.reload()} className="w-full">Done</Button>
          </div>
        ) : (
          <form onSubmit={submit} className="p-6 space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Location</Label>
                <select value={clinicId} onChange={(e) => setClinicId(e.target.value)} className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none">
                  {clinics.length === 0 && <option value="">No locations</option>}
                  {clinics.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <Label>Role</Label>
                <select value={role} onChange={(e) => setRole(e.target.value)} className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none">
                  <option value="Staff">Staff</option><option value="Provider">Provider</option><option value="Admin">Admin</option>
                </select>
              </div>
            </div>
            <div>
              <Label>Emails <span className="text-gray-400 font-normal">(one per line — name optional)</span></Label>
              <textarea
                value={raw}
                onChange={(e) => setRaw(e.target.value)}
                rows={8}
                className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm font-mono focus:ring-2 focus:ring-blue-500 focus:outline-none"
                placeholder={"jane@clinic.com\nJohn Doe, john@clinic.com\nMaria Lopez <maria@clinic.com>"}
              />
              <p className="mt-1 text-xs text-gray-500">{uniqueCount} email{uniqueCount === 1 ? '' : 's'} detected</p>
            </div>
            <div className="flex items-start gap-2 rounded-lg bg-gray-50 border border-gray-200 px-3 py-2">
              <ShieldCheck className="h-4 w-4 shrink-0 text-[#2a779b] mt-0.5" />
              <p className="text-xs text-gray-600">Each person is <span className="font-medium">created in Simply SaaS</span> at the selected location and role, and sent to your CRM invite workflow. They finish setup from the invite they receive.</p>
            </div>
            <div className="flex gap-3 pt-1">
              <Button type="button" variant="outline" onClick={onClose} className="flex-1">Cancel</Button>
              <Button type="submit" disabled={sending || uniqueCount === 0} className="flex-1">
                <Upload className="h-4 w-4" />{sending ? 'Sending…' : `Send ${uniqueCount || ''} Invite${uniqueCount === 1 ? '' : 's'}`}
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}

function PasswordModal({ user, onClose }: { user: ManagedUser; onClose: () => void }) {
  const [password, setPassword] = useState('')
  const [saving, setSaving] = useState(false)

  function generate() {
    // Readable random password: base36 chunks.
    const p = Array.from({ length: 3 }, () => Math.random().toString(36).slice(2, 6)).join('-')
    setPassword(p)
  }

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (password.length < 8) { toast.error('Password must be at least 8 characters'); return }
    setSaving(true)
    try {
      const r = await fetch(`/api/users/${user.id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }),
      })
      if (!r.ok) throw new Error((await r.json()).error)
      toast.success(`Password updated for ${user.full_name || user.email}`)
      onClose()
    } catch (e) {
      toast.error((e as Error).message || 'Could not update password')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl">
        <div className="flex items-center justify-between p-6 border-b border-gray-100">
          <h2 className="text-lg font-semibold">Set Password</h2>
          <button onClick={onClose}><X className="h-5 w-5 text-gray-400" /></button>
        </div>
        <form onSubmit={save} className="p-6 space-y-4">
          <p className="text-sm text-gray-600">New password for <span className="font-medium">{user.full_name || user.email}</span>. They’ll be signed out of other sessions and must use this password next time.</p>
          <div>
            <Label>New Password</Label>
            <Input type="text" value={password} onChange={(e) => setPassword(e.target.value)} className="mt-1 font-mono" placeholder="At least 8 characters" />
            <button type="button" onClick={generate} className="mt-2 text-xs font-medium text-[#2a779b] hover:underline">Generate a strong password</button>
          </div>
          <div className="flex gap-3 pt-1">
            <Button type="button" variant="outline" onClick={onClose} className="flex-1">Cancel</Button>
            <Button type="submit" disabled={saving} className="flex-1"><KeyRound className="h-4 w-4" />{saving ? 'Saving…' : 'Save Password'}</Button>
          </div>
        </form>
      </div>
    </div>
  )
}

function InviteModal({ clinics, onClose, onDone }: { clinics: Clinic[]; onClose: () => void; onDone: () => void }) {
  const [form, setForm] = useState({ email: '', full_name: '', role: 'Staff', password: '', clinic_id: clinics[0]?.id || '' })
  const [loading, setLoading] = useState(false)
  const [created, setCreated] = useState<{ email: string; password: string; generated: boolean } | null>(null)
  const [copied, setCopied] = useState(false)

  function set(k: string, v: string) { setForm((f) => ({ ...f, [k]: v })) }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    try {
      const res = await fetch('/api/users/invite', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form),
      })
      const data = await res.json()
      if (data.error) throw new Error(data.error)
      setCreated({ email: data.email, password: data.password, generated: data.generated })
    } catch (e: unknown) {
      toast.error((e as Error).message || 'Failed to create user')
    } finally {
      setLoading(false)
    }
  }

  function copyCreds() {
    if (!created) return
    navigator.clipboard.writeText(`Login: ${created.email}\nPassword: ${created.password}`)
    setCopied(true); setTimeout(() => setCopied(false), 2500)
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl">
        <div className="flex items-center justify-between p-6 border-b border-gray-100">
          <h2 className="text-lg font-semibold">{created ? 'User Created' : 'Add New User'}</h2>
          <button onClick={created ? onDone : onClose}><X className="h-5 w-5 text-gray-400" /></button>
        </div>

        {created ? (
          <div className="p-6 space-y-4">
            <p className="text-sm text-gray-600">Share these credentials securely with the new user. They log in at <span className="font-medium">/login</span>.</p>
            <div className="rounded-xl border border-gray-200 bg-gray-50 p-4 space-y-2 text-sm">
              <div className="flex justify-between"><span className="text-gray-500">Email</span><span className="font-mono">{created.email}</span></div>
              <div className="flex justify-between"><span className="text-gray-500">Password</span><span className="font-mono">{created.password}</span></div>
            </div>
            <button onClick={copyCreds} className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-gray-300 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50">
              {copied ? <><Check className="h-4 w-4 text-green-500" /> Copied</> : <><Copy className="h-4 w-4" /> Copy login + password</>}
            </button>
            {created.generated && <p className="text-xs text-amber-600">This is an auto-generated password — the user should change it later. You can set a new one anytime from the user’s <span className="font-medium">Password</span> action.</p>}
            <Button onClick={onDone} className="w-full">Done</Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-6 space-y-4">
            <div>
              <Label>Email *</Label>
              <Input required type="email" value={form.email} onChange={(e) => set('email', e.target.value)} className="mt-1" placeholder="user@clinic.com" />
            </div>
            <div>
              <Label>Full Name</Label>
              <Input value={form.full_name} onChange={(e) => set('full_name', e.target.value)} className="mt-1" placeholder="Jane Smith" />
            </div>
            <div>
              <Label>Role</Label>
              <select value={form.role} onChange={(e) => set('role', e.target.value)} className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none">
                <option value="Staff">Staff</option><option value="Provider">Provider</option><option value="Admin">Admin</option>
              </select>
            </div>
            {clinics.length > 0 && (
              <div>
                <Label>Location <span className="text-gray-400 font-normal">(optional)</span></Label>
                <select value={form.clinic_id} onChange={(e) => set('clinic_id', e.target.value)} className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none">
                  <option value="">— No home location —</option>
                  {clinics.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
            )}
            <div className="flex items-start gap-2 rounded-lg bg-gray-50 border border-gray-200 px-3 py-2">
              <ShieldCheck className="h-4 w-4 shrink-0 text-[#2a779b] mt-0.5" />
              <p className="text-xs text-gray-600"><span className="font-medium">{form.role} can access:</span> {modulesForRole(form.role).map((m) => m.label).join(', ')}</p>
            </div>
            <div>
              <Label>Password <span className="text-gray-400 font-normal">(optional — leave blank to auto-generate)</span></Label>
              <Input type="text" value={form.password} onChange={(e) => set('password', e.target.value)} className="mt-1 font-mono" placeholder="Set a password or leave blank" />
            </div>
            <div className="flex gap-3 pt-1">
              <Button type="button" variant="outline" onClick={onClose} className="flex-1">Cancel</Button>
              <Button type="submit" disabled={loading} className="flex-1"><KeyRound className="h-4 w-4" />{loading ? 'Creating...' : 'Create User'}</Button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
