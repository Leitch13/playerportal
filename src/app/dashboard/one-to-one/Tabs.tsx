'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

const TABS = [
  { href: '/dashboard/one-to-one', label: 'Needs attention' },
  { href: '/dashboard/one-to-one/timetable', label: 'Timetable' },
  { href: '/dashboard/one-to-one/regulars', label: 'Regulars' },
  { href: '/dashboard/one-to-one/coaches', label: 'Coaches & venues' },
  { href: '/dashboard/one-to-one/settings', label: 'Settings' },
]

export default function Tabs() {
  const path = usePathname()
  return (
    <nav className="flex w-fit max-w-full gap-1 overflow-x-auto rounded-[11px] border border-white/[0.07] bg-[#0f1a2b] p-1" aria-label="1-2-1 sections">
      {TABS.map((t) => {
        const on = t.href === '/dashboard/one-to-one' ? path === t.href : path.startsWith(t.href)
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={on ? 'page' : undefined}
            className={`inline-flex h-8 items-center whitespace-nowrap rounded-lg px-3 text-[13px] transition-colors sm:h-9 sm:px-3.5 sm:text-sm ${on ? 'bg-[#4ecde6] font-semibold text-[#04141a]' : 'text-[#c4cfdf] hover:bg-white/[0.06] hover:text-white'}`}
          >
            {t.label}
          </Link>
        )
      })}
    </nav>
  )
}
