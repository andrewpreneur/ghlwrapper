'use client'
import { useState } from 'react'
import { Activity } from 'lucide-react'

// Renders /logo.png; if the file isn't present yet, falls back to the
// original icon mark so the UI never shows a broken image.
export function BrandLogo({ size = 32, rounded = true }: { size?: number; rounded?: boolean }) {
  const [failed, setFailed] = useState(false)

  if (failed) {
    return (
      <div
        className={`flex items-center justify-center bg-[#73BCDD] ${rounded ? 'rounded-lg' : ''}`}
        style={{ height: size, width: size }}
      >
        <Activity className="text-white" style={{ height: size * 0.55, width: size * 0.55 }} />
      </div>
    )
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/logo.png"
      alt="Simply SaaS logo"
      onError={() => setFailed(true)}
      className={rounded ? 'rounded-lg object-contain' : 'object-contain'}
      style={{ height: size, width: 'auto', maxWidth: size * 3 }}
    />
  )
}
