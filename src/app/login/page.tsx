'use client'
import { useState } from 'react'
import { Eye, EyeOff, Activity } from 'lucide-react'
import { toast } from 'sonner'
import { BrandLogo } from '@/components/layout/BrandLogo'

export default function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [totpCode, setTotpCode] = useState('')
  const [totpRequired, setTotpRequired] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, totp_code: totpCode || undefined }),
      })
      const data = await res.json().catch(() => ({}))

      if (!res.ok) {
        if (data?.totp_required) {
          setTotpRequired(true)
          toast.error(data.error || 'Two-factor code required')
          return
        }
        toast.error(data?.error || 'Invalid email or password')
        return
      }
      window.location.href = '/dashboard'
    } catch {
      toast.error('Login failed. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex">

      {/* ── Left panel ─────────────────────────────────────────── */}
      <div className="hidden lg:flex lg:w-[58%] relative flex-col justify-center bg-[#0D1B2A] overflow-hidden px-16">

        {/* Subtle radial glow */}
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_60%_70%_at_45%_50%,rgba(115,188,221,0.10),transparent)]" />

        {/* Left-aligned 3-row brand stack */}
        <div className="relative z-10 max-w-lg">
          {/* Row 1 — logo + name */}
          <div className="flex items-center gap-4">
            <BrandLogo size={56} />
            <span className="text-white font-semibold tracking-tight text-3xl">Simply SaaS</span>
          </div>

          {/* Row 2 — accent tagline */}
          <p className="text-[#73BCDD] text-sm font-semibold uppercase tracking-[0.25em] mt-10">
            Your Business
          </p>

          {/* Row 3 — headline */}
          <h2 className="text-white text-5xl font-light leading-[1.1] mt-4">
            Aesthetic care,<br />
            <span className="font-semibold">beautifully simple.</span>
          </h2>
        </div>

        {/* Thin accent line at right edge */}
        <div className="absolute right-0 top-0 bottom-0 w-px bg-gradient-to-b from-transparent via-[#73BCDD]/30 to-transparent" />
      </div>

      {/* ── Right panel ────────────────────────────────────────── */}
      <div className="flex-1 flex flex-col bg-white">
        {/* Mobile brand (shown < lg) */}
        <div className="lg:hidden flex items-center gap-2.5 px-8 pt-8 pb-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#73BCDD]">
            <Activity className="h-4 w-4 text-white" />
          </div>
          <span className="font-semibold text-[#0D1B2A] text-sm">Simply SaaS</span>
        </div>

        <div className="flex-1 flex items-center justify-center px-8 py-12">
          <div className="w-full max-w-sm">

            {/* Heading */}
            <div className="mb-10">
              <h1 className="text-[#0D1B2A] text-3xl font-bold tracking-tight">Welcome back</h1>
              <p className="text-gray-400 text-sm mt-2">Sign in to your dashboard</p>
            </div>

            {/* Form */}
            <form onSubmit={handleLogin} className="space-y-5">
              {/* Email */}
              <div>
                <label className="block text-xs font-semibold text-[#0D1B2A] uppercase tracking-wider mb-2">
                  Email address
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@company.com"
                  className="w-full rounded-xl border border-gray-200 bg-gray-50/60 px-4 py-3 text-sm text-[#0D1B2A] placeholder-gray-400 transition focus:border-[#73BCDD] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#73BCDD]/20"
                />
              </div>

              {/* Password */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-xs font-semibold text-[#0D1B2A] uppercase tracking-wider">
                    Password
                  </label>
                  <a href="/forgot" className="text-xs text-[#73BCDD] hover:text-[#5aa8cc] transition-colors">
                    Forgot password?
                  </a>
                </div>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full rounded-xl border border-gray-200 bg-gray-50/60 px-4 py-3 pr-11 text-sm text-[#0D1B2A] placeholder-gray-400 transition focus:border-[#73BCDD] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#73BCDD]/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {/* Two-factor code (Admin / Provider) */}
              {totpRequired && (
                <div>
                  <label className="block text-xs font-semibold text-[#0D1B2A] uppercase tracking-wider mb-2">
                    Two-factor code
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value)}
                    placeholder="123456"
                    className="w-full rounded-xl border border-gray-200 bg-gray-50/60 px-4 py-3 text-sm tracking-[0.3em] text-[#0D1B2A] placeholder-gray-400 transition focus:border-[#73BCDD] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#73BCDD]/20"
                  />
                </div>
              )}

              {/* Submit */}
              <button
                type="submit"
                disabled={loading}
                className="relative w-full rounded-xl bg-[#0D1B2A] py-3 text-sm font-semibold text-white transition-all hover:bg-[#1a2f45] active:scale-[0.99] disabled:opacity-60 disabled:cursor-not-allowed mt-2 overflow-hidden group"
              >
                {/* Shimmer accent on hover */}
                <span className="absolute inset-0 translate-x-[-100%] group-hover:translate-x-[100%] transition-transform duration-700 bg-gradient-to-r from-transparent via-white/5 to-transparent" />
                {loading ? (
                  <span className="flex items-center justify-center gap-2">
                    <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"/>
                    </svg>
                    Signing in…
                  </span>
                ) : 'Sign in'}
              </button>
            </form>

            {/* Divider accent */}
            <div className="flex items-center gap-3 my-8">
              <div className="flex-1 h-px bg-gray-100" />
              <div className="flex gap-1">
                <span className="h-1 w-1 rounded-full bg-[#73BCDD]/40" />
                <span className="h-1 w-3 rounded-full bg-[#73BCDD]/60" />
                <span className="h-1 w-1 rounded-full bg-[#73BCDD]/40" />
              </div>
              <div className="flex-1 h-px bg-gray-100" />
            </div>

            <p className="text-center text-xs text-gray-400 leading-relaxed">
              Access is <span className="text-gray-500 font-medium">invitation-only</span>.<br />
              Contact your administrator to request access.
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="px-8 pb-8 text-center">
          <p className="text-xs text-gray-300">© {new Date().getFullYear()} Simply SaaS · All rights reserved</p>
        </div>
      </div>

    </div>
  )
}
