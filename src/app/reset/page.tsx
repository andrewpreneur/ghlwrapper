'use client'
import { useState, useEffect } from 'react'

export default function ResetPage() {
  const [token, setToken] = useState('')
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [done, setDone] = useState(false)
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(false)

  // Read ?token from the URL client-side (avoids prerender constraints).
  useEffect(() => {
    setToken(new URLSearchParams(window.location.search).get('token') || '')
  }, [])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setErr('')
    if (pw.length < 8) { setErr('Password must be at least 8 characters'); return }
    if (pw !== pw2) { setErr('Passwords don’t match'); return }
    setLoading(true)
    try {
      const r = await fetch('/api/auth/reset', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, password: pw }),
      })
      const d = await r.json()
      if (!r.ok || d.error) throw new Error(d.error || 'Could not reset password')
      setDone(true)
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#0D1B2A] p-4">
      <div className="w-full max-w-sm rounded-2xl bg-white p-8 shadow-2xl">
        {done ? (
          <div className="text-center">
            <h1 className="text-xl font-bold text-[#0D1B2A]">Password updated ✓</h1>
            <p className="mt-2 text-sm text-gray-500">You can now sign in with your new password.</p>
            <a href="/login" className="mt-6 inline-block rounded-xl bg-[#0D1B2A] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#132a42]">Go to sign in</a>
          </div>
        ) : !token ? (
          <div className="text-center">
            <h1 className="text-xl font-bold text-[#0D1B2A]">Invalid reset link</h1>
            <p className="mt-2 text-sm text-gray-500">This link is missing its token. Request a new one.</p>
            <a href="/forgot" className="mt-6 inline-block text-sm font-medium text-[#2a779b] hover:underline">Request a new link</a>
          </div>
        ) : (
          <>
            <h1 className="text-xl font-bold text-[#0D1B2A]">Set a new password</h1>
            <p className="mt-1 text-sm text-gray-500">Choose a new password for your account.</p>
            <form onSubmit={submit} className="mt-6 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#0D1B2A]">New password</label>
                <input type="password" required value={pw} onChange={(e) => setPw(e.target.value)} className="w-full rounded-xl border border-gray-200 bg-gray-50/60 px-4 py-3 text-sm focus:border-[#73BCDD] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#73BCDD]/20" placeholder="At least 8 characters" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#0D1B2A]">Confirm password</label>
                <input type="password" required value={pw2} onChange={(e) => setPw2(e.target.value)} className="w-full rounded-xl border border-gray-200 bg-gray-50/60 px-4 py-3 text-sm focus:border-[#73BCDD] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#73BCDD]/20" placeholder="Re-enter password" />
              </div>
              {err && <p className="text-sm text-red-600">{err}</p>}
              <button type="submit" disabled={loading} className="w-full rounded-xl bg-[#0D1B2A] py-3 text-sm font-semibold text-white hover:bg-[#132a42] disabled:opacity-60">
                {loading ? 'Saving…' : 'Reset password'}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  )
}
