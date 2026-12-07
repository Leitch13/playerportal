'use client'

// Phase 1A — Membership & Billing reskin tab shell. Pure presentation: a
// client component that toggles which server-rendered panel is visible. All
// three panels are rendered into the DOM and inactive ones are `hidden`, so
// every protected testid in the Overview panel stays present in the markup
// regardless of the active tab. No data fetching, no Stripe, no mutation —
// it only flips local UI state.

import { useState } from 'react'

type TabId = 'overview' | 'history' | 'payments'

const TABS: { id: TabId; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'history', label: 'Billing History' },
  { id: 'payments', label: 'Payment Methods' },
]

export default function MembershipTabs({
  overview,
  billingHistory,
  paymentMethods,
}: {
  overview: React.ReactNode
  billingHistory: React.ReactNode
  paymentMethods: React.ReactNode
}) {
  const [tab, setTab] = useState<TabId>('overview')

  return (
    <div className="space-y-4 sm:space-y-6">
      <div
        role="tablist"
        aria-label="Membership sections"
        className="grid w-full grid-cols-3 gap-1 rounded-2xl border border-[#243652] bg-[#0b1524] p-1 text-[13px] sm:inline-grid sm:w-auto sm:text-sm"
      >
        {TABS.map((t) => {
          const active = tab === t.id
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(t.id)}
              className={`rounded-xl px-2 py-2 font-semibold leading-tight transition-colors sm:px-3 ${
                active ? 'bg-[#4ecde6]/15 text-[#4ecde6] ring-1 ring-[#4ecde6]/40' : 'text-white/55 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          )
        })}
      </div>

      {/* All panels stay in the DOM; inactive ones are hidden so protected
          testids in Overview remain present in the server markup. */}
      <div hidden={tab !== 'overview'}>{overview}</div>
      <div hidden={tab !== 'history'}>{billingHistory}</div>
      <div hidden={tab !== 'payments'}>{paymentMethods}</div>
    </div>
  )
}
