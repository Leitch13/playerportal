/**
 * Recurring Revenue on Analytics, Dec 2026 premium look.
 * Same inputs, numbers, words and links as src/components/RevenueForecast.tsx
 * (still used on the dashboard home), drawn in the cyan premium card.
 */

import Link from 'next/link'

interface Props {
  mrr: number
  arr: number
  activeSubs: number
  atRiskMrr: number
  atRiskCount: number
  trialingCount: number
  trialingMrr: number
  bookingSlug?: string
}

function formatMoney(n: number, opts: { compact?: boolean } = {}): string {
  if (opts.compact && n >= 1000) {
    return `£${(n / 1000).toFixed(1)}k`
  }
  return `£${n.toFixed(n >= 100 ? 0 : n >= 10 ? 0 : 2)}`
}

const card = 'relative overflow-hidden rounded-3xl border border-[#243652] bg-gradient-to-b from-[#132238] to-[#0d1726] p-5 shadow-[0_18px_50px_-24px_rgba(0,0,0,0.9)] sm:p-6'
const glow = <div className="pointer-events-none absolute -top-24 left-1/2 h-48 w-[70%] -translate-x-1/2 rounded-full bg-[#4ecde6]/10 blur-3xl" aria-hidden />
const icon = (
  <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#4ecde6]/30 bg-[#4ecde6]/10 text-[#4ecde6]">
    <svg className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth={1.9} viewBox="0 0 24 24" aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 17l6-6 4 4 8-8M15 7h6v6" />
    </svg>
  </span>
)

export default function RecurringRevenueCard({ mrr, arr, activeSubs, atRiskMrr, atRiskCount, trialingCount, trialingMrr, bookingSlug }: Props) {
  const hasRevenue = mrr > 0 || activeSubs > 0
  const averagePerParent = activeSubs > 0 ? mrr / activeSubs : 0

  if (!hasRevenue) {
    return (
      <section className={card} data-testid="analytics-recurring-revenue">
        {glow}
        <div className="relative">
          <div className="mb-3 flex items-center gap-3">
            {icon}
            <h2 className="font-display text-lg font-bold text-white">Recurring Revenue</h2>
          </div>
          <p className="font-display text-4xl font-extrabold tabular-nums text-white">£0<span className="ml-1 font-sans text-base font-medium text-[#8c9ab0]">/mo</span></p>
          <p className="mt-1 text-sm text-[#a9b6ca]">No active subscriptions yet. Your first paying parent will show up here.</p>
          {bookingSlug ? (
            <div className="mt-4 flex flex-wrap gap-2">
              <a href={`/book/${bookingSlug}`} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center gap-1.5 rounded-[11px] bg-[#4ecde6] px-4 text-sm font-semibold text-[#04141a] transition hover:bg-[#7fdcee]">
                Preview booking page
                <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2.2} viewBox="0 0 24 24" aria-hidden><path strokeLinecap="round" strokeLinejoin="round" d="M14 5l7 7m0 0l-7 7m7-7H3" /></svg>
              </a>
              <Link href="/dashboard/players/import" className="inline-flex h-10 items-center rounded-[11px] border border-white/[0.12] px-4 text-sm font-medium text-white transition-colors hover:border-[#4ecde6]">
                Import existing players
              </Link>
            </div>
          ) : null}
        </div>
      </section>
    )
  }

  const cell = 'rounded-2xl border border-white/[0.06] bg-[#0b1524]/70 px-4 py-3'
  return (
    <section className={card} data-testid="analytics-recurring-revenue">
      {glow}
      <div className="relative grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] lg:items-center">
        <div>
          <div className="mb-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              {icon}
              <h2 className="font-display text-lg font-bold text-white">Recurring Revenue</h2>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#4ecde6]/30 px-2.5 py-0.5 text-[11px] font-semibold text-[#4ecde6]"><span className="h-1.5 w-1.5 rounded-full bg-[#4ecde6]" />Live</span>
          </div>
          <div className="flex items-baseline gap-2">
            <p className="font-display text-4xl font-extrabold tracking-[-0.02em] tabular-nums text-white sm:text-5xl">{formatMoney(mrr)}</p>
            <span className="text-base font-medium text-[#8c9ab0]">/month</span>
          </div>
          <p className="mt-1 text-[13px] text-[#a9b6ca]">
            Projected annual revenue: <span className="font-semibold text-white">{formatMoney(arr, { compact: true })}</span>
          </p>
        </div>
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            <div className={cell}>
              <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8c9ab0]">Active subs</p>
              <p className="mt-1 font-display text-xl font-extrabold tabular-nums text-white">{activeSubs}</p>
            </div>
            <div className={cell}>
              <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8c9ab0]">Avg / parent</p>
              <p className="mt-1 font-display text-xl font-extrabold tabular-nums text-white">{formatMoney(averagePerParent)}</p>
            </div>
            <div className={cell}>
              <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8c9ab0]">In trial</p>
              <p className="mt-1 font-display text-xl font-extrabold tabular-nums text-white">{trialingCount}</p>
              {trialingMrr > 0 && <p className="mt-0.5 text-[11px] text-[#4ecde6]">+{formatMoney(trialingMrr)} pending</p>}
            </div>
          </div>
          {atRiskCount > 0 && (
            <div className="flex items-center gap-3 rounded-2xl border border-[#d8a95a]/30 bg-[#d8a95a]/[0.08] p-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#d8a95a]/30 text-[#e2bc7a]">
                <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-bold text-[#e2bc7a]">{atRiskCount} subscription{atRiskCount !== 1 ? 's' : ''} at risk</p>
                <p className="text-[12px] text-[#c4cfdf]">{formatMoney(atRiskMrr)} MRR — payment failed, parent needs to update card</p>
              </div>
              <Link href="/dashboard/payments?status=past_due" className="inline-flex h-9 shrink-0 items-center rounded-[9px] border border-white/[0.12] px-3 text-[13px] font-medium text-white transition-colors hover:border-[#4ecde6]">
                View
              </Link>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
