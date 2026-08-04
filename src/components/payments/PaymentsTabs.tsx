'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { CreditCard } from 'lucide-react'

// Shared tab header for the Payments area.
export function PaymentsTabs() {
  const pathname = usePathname()
  const tabs = [
    { href: '/payments', label: 'Payments', icon: CreditCard },
  ]

  return (
    <div className="flex items-center gap-1 border-b border-gray-200 mb-5 overflow-x-auto">
      {tabs.map((t) => {
        const active = pathname === t.href || pathname.startsWith(t.href + '/')
        return (
          <Link
            key={t.href}
            href={t.href}
            className={`inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium border-b-2 -mb-px whitespace-nowrap transition-colors ${
              active ? 'border-[#0a0a0a] text-[#0a0a0a]' : 'border-transparent text-gray-500 hover:text-gray-800'
            }`}
          >
            <t.icon className="h-4 w-4" /> {t.label}
          </Link>
        )
      })}
    </div>
  )
}
