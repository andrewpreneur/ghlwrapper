import { Activity } from 'lucide-react'

// Simply SaaS brand mark — a rounded blue tile with the pulse glyph.
export function BrandLogo({ size = 32, rounded = true }: { size?: number; rounded?: boolean }) {
  return (
    <div
      className={`flex shrink-0 items-center justify-center bg-gradient-to-br from-[#262626] to-[#0a0a0a] ${rounded ? 'rounded-lg' : ''}`}
      style={{ height: size, width: size }}
    >
      <Activity className="text-white" style={{ height: size * 0.55, width: size * 0.55 }} />
    </div>
  )
}
