'use client'
import { useState } from 'react'

export default function ForgotPage() {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [loading, setLoading] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    try {
      await fetch('/api/auth/forgot', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }),
      })
      setSent(true)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#0D1B2A] p-4">
      <div className="w-full max-w-sm rounded-2xl bg-white p-8 shadow-2xl">
        {sent ? (
          <div className="text-center">
            <h1 className="text-xl font-bold text-[#0D1B2A]">Check your email</h1>
            <p className="mt-2 text-sm text-gray-500">
              If an account exists for <span className="font-medium">{email}</span>, we’ve sent a link to reset your password. The link expires in 1 hour.
            </p>
            <a href="/login" className="mt-6 inline-block text-sm font-medium text-[#0a0a0a] hover:underline">Back to sign in</a>
          </div>
        ) : (
          <>
            <h1 className="text-xl font-bold text-[#0D1B2A]">Forgot your password?</h1>
            <p className="mt-1 text-sm text-gray-500">Enter your email and we’ll send you a reset link.</p>
            <form onSubmit={submit} className="mt-6 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#0D1B2A]">Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl border border-gray-200 bg-gray-50/60 px-4 py-3 text-sm text-[#0D1B2A] focus:border-[#171717] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#171717]/20"
                  placeholder="you@clinic.com"
                />
              </div>
              <button type="submit" disabled={loading} className="w-full rounded-xl bg-[#0D1B2A] py-3 text-sm font-semibold text-white hover:bg-[#132a42] disabled:opacity-60">
                {loading ? 'Sending…' : 'Send reset link'}
              </button>
            </form>
            <a href="/login" className="mt-4 inline-block text-sm text-[#0a0a0a] hover:underline">Back to sign in</a>
          </>
        )}
      </div>
    </div>
  )
}
