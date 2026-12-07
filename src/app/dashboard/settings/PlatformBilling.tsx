'use client'

import { useState, useEffect } from 'react'

interface PlatformPlan {
  id: string
  name: string
  slug: string
  monthly_price: number
  transaction_fee_percent: number
  features: string[]
  sort_order: number
}

interface PlatformStatus {
  currentPlan: PlatformPlan | null
  allPlans: PlatformPlan[]
  status: 'trial' | 'active' | 'past_due' | 'cancelled'
  trialDaysRemaining: number
  trialEndsAt: string | null
  hasSubscription: boolean
}

const ALL_FEATURES = [
  'Unlimited players', 'Unlimited classes', 'Full analytics', 'Priority support',
  'Custom branding', 'Merch shop', 'Session planner', 'Drill library',
  'White-label', 'QR attendance', 'Parent portal', 'Messaging',
  'Camps & events', 'CSV exports', 'Audit log',
]

export default function PlatformBilling({
  usage,
}: {
  usage: { players: number; coaches: number; classes: number }
}) {
  const [data, setData] = useState<PlatformStatus | null>(null)
  const [loading, setLoading] = useState(true)
  const [showPlans, setShowPlans] = useState(false)
  const [subscribing, setSubscribing] = useState<string | null>(null)

  useEffect(() => {
    fetchStatus()
  }, [])

  async function fetchStatus() {
    try {
      const res = await fetch('/api/platform/status')
      const json = await res.json()
      setData(json)
    } catch {
      // ignore
    } finally {
      setLoading(false)
    }
  }

  async function handleSubscribe(planSlug: string) {
    setSubscribing(planSlug)
    try {
      const res = await fetch('/api/platform/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ planSlug }),
      })
      const json = await res.json()
      if (json.url) {
        window.location.href = json.url
      }
    } catch {
      // ignore
    } finally {
      setSubscribing(null)
    }
  }

  async function handleManageBilling() {
    setSubscribing('manage')
    try {
      const res = await fetch('/api/platform/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ planSlug: data?.currentPlan?.slug || 'starter' }),
      })
      const json = await res.json()
      if (json.url) {
        window.location.href = json.url
      }
    } catch {
      // ignore
    } finally {
      setSubscribing(null)
    }
  }

  if (loading) {
    return (
      <div className="animate-pulse space-y-4">
        <div className="h-6 bg-white/5 rounded w-48" />
        <div className="h-40 rounded-3xl border border-[#243652] bg-[#132238]" />
      </div>
    )
  }

  if (!data) return null

  const currentPlan = data.currentPlan
  // Sprint 14b.1 (QW5) — unified copy "Free Trial — N days remaining"
  // matches the layout banner, the readiness widget detail, and the
  // lock screen. Was: "Trial - N days remaining".
  const statusLabel =
    data.status === 'trial'
      ? `Free Trial — ${data.trialDaysRemaining} day${data.trialDaysRemaining !== 1 ? 's' : ''} remaining`
      : data.status === 'active'
        ? 'Active'
        : data.status === 'past_due'
          ? 'Past Due'
          : 'Cancelled'

  const statusColor =
    data.status === 'active'
      ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
      : data.status === 'trial'
        ? 'bg-[#4ecde6]/[0.12] text-[#4ecde6] border-[#4ecde6]/30'
        : data.status === 'past_due'
          ? 'bg-amber-500/20 text-amber-400 border-amber-500/30'
          : 'bg-red-500/20 text-red-400 border-red-500/30'

  return (
    <div className="space-y-4">
      {/* Current Plan Card - Dark Glass */}
      <div className="relative overflow-hidden rounded-3xl border border-[#243652] bg-gradient-to-b from-[#132238] to-[#0d1726] p-5 shadow-[0_18px_50px_-24px_rgba(0,0,0,0.9)] sm:p-7">
        {/* Glow effect */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-36 bg-[radial-gradient(120%_100%_at_0%_0%,rgba(78,205,230,0.16),transparent_60%)]" />

        <div className="relative space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="font-display text-xl font-extrabold tracking-[-0.01em] text-white">Platform Plan</h3>
              <p className="text-sm text-[#a9b6ca] mt-0.5">
                {currentPlan ? currentPlan.name : 'No plan selected'}
              </p>
            </div>
            <span
              className={`px-3 py-1 rounded-full text-xs font-bold border ${statusColor}`}
            >
              {statusLabel}
            </span>
          </div>

          {/* Plan details */}
          {currentPlan && (
            <div className="grid grid-cols-2 gap-4">
              <div className="rounded-2xl bg-[#0b1524]/60 border border-white/[0.07] p-4">
                <p className="text-[#8c9ab0] uppercase tracking-[0.12em] font-bold text-[10px]">
                  Monthly Price
                </p>
                <p className="font-display text-[28px] font-extrabold leading-none tracking-[-0.02em] tabular-nums text-white mt-2">
                  &pound;{Number(currentPlan.monthly_price).toFixed(0)}
                  <span className="text-sm font-normal text-[#8c9ab0]">/mo</span>
                </p>
              </div>
              <div className="rounded-2xl bg-[#0b1524]/60 border border-white/[0.07] p-4">
                <p className="text-[#8c9ab0] uppercase tracking-[0.12em] font-bold text-[10px]">
                  Transaction Fee
                </p>
                <p className="font-display text-[28px] font-extrabold leading-none tracking-[-0.02em] tabular-nums text-white mt-2">
                  {`${Number(currentPlan.transaction_fee_percent)}%`}
                </p>
              </div>
            </div>
          )}

          {/* All features included */}
          <div className="space-y-3">
            <p className="text-[#8c9ab0] uppercase tracking-[0.12em] font-bold text-[10px]">
              Your Plan Includes
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {ALL_FEATURES.map((feat) => (
                <div key={feat} className="flex items-center gap-2 text-xs text-[#c9d3e1]">
                  <svg className="w-3.5 h-3.5 text-[#4ecde6] shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                  {feat}
                </div>
              ))}
            </div>
          </div>

          {/* Usage stats (no limits) */}
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-2xl bg-[#0b1524]/60 border border-white/[0.07] p-3 text-center">
              <p className="text-xs text-[#8c9ab0]">Players</p>
              <p className="font-display text-xl font-extrabold tabular-nums text-white">{usage.players}</p>
            </div>
            <div className="rounded-2xl bg-[#0b1524]/60 border border-white/[0.07] p-3 text-center">
              <p className="text-xs text-[#8c9ab0]">Coaches</p>
              <p className="font-display text-xl font-extrabold tabular-nums text-white">{usage.coaches}</p>
            </div>
            <div className="rounded-2xl bg-[#0b1524]/60 border border-white/[0.07] p-3 text-center">
              <p className="text-xs text-[#8c9ab0]">Classes</p>
              <p className="font-display text-xl font-extrabold tabular-nums text-white">{usage.classes}</p>
            </div>
          </div>

          {/* Actions */}
          <div className="flex flex-wrap gap-3 pt-2">
            <button
              onClick={() => setShowPlans(!showPlans)}
              className="inline-flex h-[42px] items-center justify-center rounded-[11px] bg-[#4ecde6] px-[18px] text-sm font-semibold text-[#04141a] transition-colors hover:bg-[#8fe3f2] disabled:opacity-50"
            >
              {showPlans ? 'Hide Plans' : 'Change Plan'}
            </button>
            {data.hasSubscription && (
              <button
                onClick={handleManageBilling}
                disabled={subscribing === 'manage'}
                className="inline-flex h-[42px] items-center px-[18px] text-sm font-semibold disabled:opacity-50 rounded-[10px] border border-white/[0.12] text-white transition-colors hover:border-[#4ecde6]"
              >
                {subscribing === 'manage' ? 'Loading...' : 'Manage Billing'}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Plan Selection */}
      {showPlans && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {data.allPlans.map((plan) => {
            const isCurrentPlan = currentPlan?.id === plan.id
            const features: string[] =
              typeof plan.features === 'string'
                ? JSON.parse(plan.features)
                : plan.features || []
            const isPro = plan.slug === 'pro'

            return (
              <div
                key={plan.id}
                className={`relative overflow-hidden rounded-3xl border p-5 transition-all ${
                  isPro
                    ? 'border-[#4ecde6]/50 bg-gradient-to-b from-[#132238] to-[#0d1726] shadow-[0_18px_50px_-24px_rgba(0,0,0,0.9)]'
                    : 'border-[#243652] bg-gradient-to-b from-[#132238] to-[#0d1726]'
                }`}
              >
                {isPro && (
                  <div className="absolute top-0 right-0 bg-[#4ecde6] text-[#04141a] text-[10px] font-bold tracking-[0.12em] px-3 py-1 rounded-bl-xl">
                    POPULAR
                  </div>
                )}

                <div className="space-y-4">
                  <div>
                    <h4 className="text-base font-bold text-white">{plan.name}</h4>
                    <div className="flex items-baseline gap-1 mt-1">
                      <span className="font-display text-3xl font-extrabold tabular-nums text-white">
                        &pound;{Number(plan.monthly_price).toFixed(0)}
                      </span>
                      <span className="text-sm text-[#8c9ab0]">/mo</span>
                    </div>
                    <p className="text-xs text-[#a9b6ca] mt-1">
                      {`${Number(plan.transaction_fee_percent)}% transaction fee`}
                    </p>
                  </div>

                  <ul className="space-y-2">
                    {features.map((feature, i) => (
                      <li
                        key={i}
                        className="flex items-start gap-2 text-xs text-[#c9d3e1]"
                      >
                        <svg
                          className="w-3.5 h-3.5 text-[#4ecde6] shrink-0 mt-0.5"
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                          strokeWidth={2.5}
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            d="M5 13l4 4L19 7"
                          />
                        </svg>
                        {feature}
                      </li>
                    ))}
                  </ul>

                  <button
                    onClick={() => handleSubscribe(plan.slug)}
                    disabled={isCurrentPlan || subscribing === plan.slug}
                    className={`w-full py-2.5 rounded-[11px] text-sm font-semibold transition-all ${
                      isCurrentPlan
                        ? 'bg-white/[0.04] text-[#8c9ab0] border border-white/[0.08] cursor-default'
                        : isPro
                          ? 'bg-[#4ecde6] text-[#04141a] hover:bg-[#8fe3f2] disabled:opacity-50'
                          : 'text-white border border-white/[0.12] hover:border-[#4ecde6] disabled:opacity-50'
                    }`}
                  >
                    {isCurrentPlan
                      ? 'Current Plan'
                      : subscribing === plan.slug
                        ? 'Loading...'
                        : 'Select Plan'}
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

