import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import Invoices from './Invoices'
import { getOrgFeatures, FEATURE_LABELS, FEATURE_MIN_TIER, tierLabel, type FeatureKey, type PlanTier } from '@/lib/features'

export const metadata = { title: 'Billing & Plan | Player Portal' }

interface PlanRow {
  id: string
  slug: string
  name: string
  monthly_price: number
  transaction_fee_percent: number
  feature_keys: string[] | null
}

const TIER_FEATURE_GROUPS: { tier: PlanTier; heading: string; features: FeatureKey[] }[] = [
  {
    tier: 'starter',
    heading: 'Core features',
    features: [
      'players', 'booking_page', 'stripe_payments', 'scheduling',
      'attendance', 'parent_portal', 'csv_import', 'basic_announcements',
    ],
  },
  {
    tier: 'pro',
    heading: 'Everything in Starter, plus',
    features: [
      'progress_reviews', 'messaging', 'photo_gallery', 'waitlists',
      'referrals', 'analytics', 'session_plans', 'achievements',
      'parent_digests', 'engagement', 'camps',
    ],
  },
  {
    tier: 'enterprise',
    heading: 'Everything in Pro, plus',
    features: [
      'white_label', 'shop', 'api_access',
      'audit_log', 'cpd_compliance', 'unlimited_coaches', 'priority_support',
    ],
  },
]

export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<{ feature?: string }>
}) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/signin')

  const { data: profile } = await supabase
    .from('profiles')
    .select('role, organisation_id')
    .eq('id', user.id)
    .single()

  if (!profile?.organisation_id) redirect('/dashboard')
  // Only admins can manage billing
  if (profile.role !== 'admin') redirect('/dashboard')

  const [featureCtx, plansResult] = await Promise.all([
    getOrgFeatures(profile.organisation_id),
    supabase
      .from('platform_plans')
      .select('id, slug, name, monthly_price, transaction_fee_percent, feature_keys')
      .eq('is_active', true)
      .order('sort_order'),
  ])

  const allPlans = (plansResult.data || []) as PlanRow[]
  // Every active tier has cost £35 with the same features since the Aug
  // pricing change; until migration 115 retires the extra rows, offer one.
  const samePrice = new Set(allPlans.map(p => Number(p.monthly_price))).size <= 1
  const plans = samePrice && allPlans.length > 1
    ? [allPlans.find(p => p.slug === 'pro') || allPlans[0]]
    : allPlans
  const single = plans.length === 1
  const params = await searchParams
  const blockedFeature = params.feature as FeatureKey | undefined
  const blockedTier = blockedFeature ? FEATURE_MIN_TIER[blockedFeature] : null
  const currentPlanSlug = featureCtx.planSlug
  // The summary strip shows the academy's own plan only when its row is one of the active plans; otherwise it is left out.
  const currentRow = allPlans.find(p => p.slug === currentPlanSlug) || null
  const statCard = 'flex flex-col gap-2 rounded-3xl border border-[#243652] bg-gradient-to-b from-[#132238] to-[#0d1726] px-5 py-[18px] shadow-[0_18px_40px_rgba(0,0,0,0.32)]'
  const statLabel = 'text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8c9ab0]'
  const statNum = 'font-display text-[28px] font-extrabold leading-none tracking-[-0.02em] tabular-nums sm:text-[32px]'
  const card = 'rounded-3xl border border-[#243652] bg-gradient-to-b from-[#132238] to-[#0d1726] shadow-[0_18px_40px_rgba(0,0,0,0.32)]'

  return (
    <div className="space-y-6">
      {/* Blocked feature banner */}
      {blockedFeature && blockedTier && (
        <div className="rounded-3xl border border-[#4ecde6]/30 bg-gradient-to-r from-[#4ecde6]/10 to-[#4ecde6]/5 p-5">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-xl border border-[#4ecde6]/30 bg-[#4ecde6]/15 text-[#4ecde6]">
              <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8} aria-hidden><rect x="5" y="11" width="14" height="10" rx="2" /><path strokeLinecap="round" d="M8 11V8a4 4 0 018 0v3" /></svg>
            </div>
            <div className="flex-1">
              <h2 className="text-base font-bold text-[#4ecde6]">
                {FEATURE_LABELS[blockedFeature]} requires {tierLabel(blockedTier)}
              </h2>
              <p className="mt-1 text-sm text-[#c4cfdf]">
                Upgrade to <strong className="text-white">{tierLabel(blockedTier)}</strong> to unlock this feature and many others below.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="min-w-0">
        <h1 className="font-display text-[28px] font-extrabold tracking-[-0.02em] text-white sm:text-[32px]">Billing &amp; Plan</h1>
        <p className="mt-1 text-sm text-[#a9b6ca]">
          {featureCtx.pilot ? (
            <>You&apos;re on a <strong className="text-emerald-400">pilot programme</strong> with full access to all features.</>
          ) : featureCtx.planName ? (
            <>You&apos;re currently on the <strong className="text-white">{featureCtx.planName}</strong> plan.</>
          ) : (
            <>You don&apos;t have an active plan yet.</>
          )}
        </p>
        {/* Sprint 14b.1 (QW3) — explicit no-auto-charge reassurance,
            shown when there is no active plan (trial or expired-trial
            state). Pilot academies and paying plans skip this line. */}
        {!featureCtx.pilot && !featureCtx.planName && (
          <p
            data-testid="billing-page-no-charge"
            className="mt-2 text-xs leading-snug text-[#a9b6ca]"
          >
            <span className="font-semibold text-white">You won&apos;t be charged unless you choose a plan below.</span>{' '}
            No card on file.
          </p>
        )}
      </div>

      {currentRow && !featureCtx.pilot && (
        <section aria-label="Your plan at a glance" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3" data-testid="billing-summary">
          <div className={statCard}>
            <p className={statLabel}>Your plan</p>
            <p className={`${statNum} truncate text-white`}>{currentRow.name}</p>
            <p className="text-[12.5px] text-[#a9b6ca]">billed monthly</p>
          </div>
          <div className={statCard}>
            <p className={statLabel}>Each month</p>
            <p className={`${statNum} text-white`}>&pound;{Number(currentRow.monthly_price).toFixed(0)}</p>
            <p className="text-[12.5px] text-[#a9b6ca]">invoice emailed when paid</p>
          </div>
          <div className={`${statCard} col-span-2 lg:col-span-1`}>
            <p className={statLabel}>Transaction fee</p>
            <p className={`${statNum} text-[#4ecde6]`}>{Number(currentRow.transaction_fee_percent)}%</p>
            <p className="text-[12.5px] text-[#a9b6ca]">on payments parents make</p>
          </div>
        </section>
      )}

      {/* Plan comparison. One plan since the Aug pricing change: if every
          active row costs the same, show a single card with everything in
          it rather than three identical "options" (Talent FA, 10 Sep). */}
      <div className={single ? 'max-w-md' : 'grid grid-cols-1 md:grid-cols-3 gap-4'}>
        {plans.map((plan, i) => {
          const isCurrent = plan.slug === currentPlanSlug
          const isFeatured = single || plan.slug === 'pro'
          const group = single
            ? { tier: plan.slug as PlanTier, heading: 'Everything included', features: TIER_FEATURE_GROUPS.flatMap(g => g.features) }
            : TIER_FEATURE_GROUPS.find(g => g.tier === plan.slug)
          return (
            <div
              key={plan.id}
              className={`relative flex flex-col rounded-3xl p-6 shadow-[0_18px_40px_rgba(0,0,0,0.32)] transition-all duration-300 ${
                isFeatured
                  ? 'border border-[#4ecde6]/40 bg-gradient-to-b from-[#16304a] to-[#0d1726]'
                  : 'border border-[#243652] bg-gradient-to-b from-[#132238] to-[#0d1726]'
              }`}
            >
              {isFeatured && !single && (
                <div className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-0.5 bg-[#4ecde6] text-[#0a0a0a] text-[10px] font-bold uppercase tracking-wider rounded-full">
                  Most Popular
                </div>
              )}
              {isCurrent && (
                <div className="absolute -top-3 right-4 rounded-full bg-[#67c79a] px-3 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#04141a]">
                  Current
                </div>
              )}

              <div className="mb-5">
                <h3 className="mb-2 font-display text-[17px] font-bold text-white">{plan.name}</h3>
                <div className="flex items-baseline gap-1 mb-1">
                  <span className="font-display text-[36px] font-extrabold leading-none tracking-[-0.02em] text-white">
                    &pound;{Number(plan.monthly_price).toFixed(0)}
                  </span>
                  <span className="text-sm text-[#a9b6ca]">/mo</span>
                </div>
                <p className="mt-1 text-sm text-[#c4cfdf]">
                  {Number(plan.transaction_fee_percent)}% transaction fee
                </p>
                {/* Sprint 14b.1 (QW6) — billing-transparency clarifier
                    on each plan card. Stripe Checkout is mode:'subscription'
                    with no trial_period_days, so the first month is billed
                    immediately on click. Surface that here so the owner is
                    never surprised at Checkout. */}
                <p className="mt-1.5 text-xs leading-snug text-[#a9b6ca]">
                  Billed monthly · charged immediately when you choose this plan
                </p>
              </div>

              {group && (
                <div className="mb-5">
                  <h4 className="mb-2.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8c9ab0]">
                    {group.heading}
                  </h4>
                  <ul className="space-y-1.5">
                    {group.features.map(fk => (
                      <li key={fk} className="flex items-start gap-2 text-[13px] text-[#c4cfdf]">
                        <svg className="w-3.5 h-3.5 text-[#4ecde6] shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                        </svg>
                        <span>{FEATURE_LABELS[fk]}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {isCurrent ? (
                <button
                  disabled
                  className="mt-auto block cursor-not-allowed rounded-[10px] border border-[#293b58] py-2.5 text-center text-sm font-semibold text-[#a9b6ca]"
                >
                  Current plan
                </button>
              ) : (
                <Link
                  href={`/dashboard/settings?section=billing&upgrade=${plan.slug}`}
                  className={`mt-auto block rounded-[10px] py-2.5 text-center text-sm font-semibold transition-all ${
                    isFeatured
                      ? 'bg-[#4ecde6] text-[#04141a] hover:bg-[#8fe3f2]'
                      : 'border border-[#293b58] bg-white/[0.06] text-white hover:bg-white/[0.1]'
                  }`}
                >
                  {currentPlanSlug && plans.findIndex(p => p.slug === plan.slug) > plans.findIndex(p => p.slug === currentPlanSlug)
                    ? `Upgrade to ${plan.name}`
                    : currentPlanSlug
                    ? `Switch to ${plan.name}`
                    : `Choose ${plan.name}`}
                </Link>
              )}
            </div>
          )
        })}
      </div>

      {/* Current plan details */}
      {featureCtx.planName && !featureCtx.pilot && (
        <div className={`${card} p-5 sm:p-6`}>
          <h2 className="mb-4 font-display text-[17px] font-bold tracking-[-0.01em] text-white">What you have access to</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {Array.from(featureCtx.features).map(fk => (
              <div key={fk} className="flex items-center gap-2 text-[13px] text-[#c4cfdf]">
                <svg className="w-3.5 h-3.5 text-[#4ecde6] shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                </svg>
                <span>{FEATURE_LABELS[fk as FeatureKey] || fk}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Invoices (Player Portal's own £35 invoices, with PDFs) */}
      <Invoices orgId={profile.organisation_id} />

      {/* Settings shortcut */}
      <div className="text-center text-sm text-[#a9b6ca]">
        Manage your Stripe subscription and payment method in{' '}
        <Link href="/dashboard/settings" className="text-[#4ecde6] hover:underline">
          Settings
        </Link>
        .
      </div>
    </div>
  )
}
