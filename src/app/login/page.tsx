'use client'
import { useState } from 'react'
import { motion } from 'motion/react'
import { Eye, EyeOff } from 'lucide-react'
import { toast } from 'sonner'
import { BrandLogo } from '@/components/layout/BrandLogo'
import { DiaTextReveal } from '@/components/ui/dia-text-reveal'
import { ShineBorder } from '@/components/ui/shine-border'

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
    <div className="min-h-screen flex flex-col items-center justify-center bg-[#fafafa] px-4 py-12">
      <div className="w-full max-w-sm">

        {/* Brand + headline — staggered entrance */}
        <div className="flex flex-col items-center text-center mb-8">
          <motion.div
            initial={{ opacity: 0, scale: 0.6, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 300, damping: 20 }}
          >
            <BrandLogo size={48} />
          </motion.div>
          <h1 className="mt-5">
            <DiaTextReveal
              text="Simply SaaS"
              duration={1.6}
              delay={0.35}
              repeat
              repeatDelay={3.5}
              startOnView={false}
              className="text-4xl font-bold tracking-tight"
              textColor="#0a0a0a"
            />
          </h1>
          <motion.p
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.5, duration: 0.4 }}
            className="mt-2 text-sm text-gray-500"
          >
            Sign in to your dashboard
          </motion.p>
        </div>

        {/* Form card — slides up after the headline, with its own shine */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.25, duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          className="relative rounded-2xl border border-gray-200 bg-white p-6 shadow-sm sm:p-8"
        >
          <ShineBorder borderWidth={2} duration={10} shineColor={['#00000014', '#00000059']} />
          <form onSubmit={handleLogin} className="space-y-5">
            {/* Email */}
            <div>
              <label htmlFor="email" className="mb-1.5 block text-sm font-medium text-gray-900">
                Email address
              </label>
              <input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                className="w-full rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-sm text-gray-900 placeholder-gray-400 transition focus:border-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-400"
              />
            </div>

            {/* Password */}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label htmlFor="password" className="block text-sm font-medium text-gray-900">
                  Password
                </label>
                <a href="/forgot" className="text-xs text-gray-500 transition-colors hover:text-gray-900">
                  Forgot password?
                </a>
              </div>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 pr-11 text-sm text-gray-900 placeholder-gray-400 transition focus:border-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-400"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 transition-colors hover:text-gray-600"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {/* Two-factor code (Admin / Provider) */}
            {totpRequired && (
              <div>
                <label htmlFor="totp" className="mb-1.5 block text-sm font-medium text-gray-900">
                  Two-factor code
                </label>
                <input
                  id="totp"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value)}
                  placeholder="123456"
                  className="w-full rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-sm tracking-[0.3em] text-gray-900 placeholder-gray-400 transition focus:border-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-400"
                />
              </div>
            )}

            {/* Submit */}
            <div className="relative overflow-hidden rounded-xl">
              <button
                type="submit"
                disabled={loading}
                className="h-11 w-full rounded-xl bg-gray-900 text-sm font-medium text-white transition hover:bg-gray-800 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading ? (
                  <span className="flex items-center justify-center gap-2">
                    <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                    </svg>
                    Signing in…
                  </span>
                ) : (
                  'Sign in'
                )}
              </button>
              <ShineBorder borderWidth={3} duration={5} shineColor={['#ffffff55', '#ffffffee', '#ffffff55']} />
            </div>
          </form>
        </motion.div>

        {/* Footer */}
        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.7, duration: 0.5 }}
          className="mt-8 text-center text-xs text-gray-400"
        >
          © {new Date().getFullYear()} Simply SaaS · Access is invitation-only.
        </motion.p>
      </div>
    </div>
  )
}
