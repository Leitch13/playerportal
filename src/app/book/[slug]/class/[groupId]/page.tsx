// Auth-contamination fix — this is a fully public read surface (no
// owner-preview, no parent self-service). Every query goes through the
// pure-anon client so logged-in cross-org viewers see the same plans,
// groups, and capacity numbers as anon viewers. See
// src/lib/supabase/public.ts for the full reasoning.
import { createPublicClient } from '@/lib/supabase/public'
import Link from 'next/link'
import ShareButton from './ShareButton'
import StickyBookBar from './StickyBookBar'
import { isQuarterlyEnabledForOrg } from '@/lib/quarterly-billing'
import ClassWaitlistCTA from './ClassWaitlistCTA'
import TermInfo from '@/components/TermInfo'
import { brandOnDark } from '@/lib/brand-colour'

const CLASS_TYPE_CONFIG: Record<string, { label: string; gradient: string; color: string }> = {
  group: { label: 'Group Session', gradient: 'from-blue-600/30 via-blue-900/20 to-transparent', color: '#3b82f6' },
  small_group: { label: 'Small Group', gradient: 'from-purple-600/30 via-purple-900/20 to-transparent', color: '#a855f7' },
  '1-2-1': { label: '1-2-1 Individual', gradient: 'from-amber-600/30 via-amber-900/20 to-transparent', color: '#f59e0b' },
  '2-1': { label: '2-1 Pair Training', gradient: 'from-orange-600/30 via-orange-900/20 to-transparent', color: '#f97316' },
  gk: { label: 'Goalkeeper Training', gradient: 'from-yellow-600/30 via-yellow-900/20 to-transparent', color: '#eab308' },
  soccer_tots: { label: 'Soccer Tots', gradient: 'from-pink-600/30 via-pink-900/20 to-transparent', color: '#ec4899' },
  academy: { label: 'Academy Programme', gradient: 'from-indigo-600/30 via-indigo-900/20 to-transparent', color: '#6366f1' },
  accelerator: { label: 'Accelerator Programme', gradient: 'from-rose-600/30 via-rose-900/20 to-transparent', color: '#f43f5e' },
  elite: { label: 'Elite Development', gradient: 'from-violet-600/30 via-violet-900/20 to-transparent', color: '#8b5cf6' },
  camp: { label: 'Football Camp', gradient: 'from-green-600/30 via-green-900/20 to-transparent', color: '#22c55e' },
  trial: { label: 'Trial Session', gradient: 'from-cyan-600/30 via-cyan-900/20 to-transparent', color: '#06b6d4' },
  girls: { label: 'Girls Only', gradient: 'from-fuchsia-600/30 via-fuchsia-900/20 to-transparent', color: '#d946ef' },
  adults: { label: 'Adult Session', gradient: 'from-slate-600/30 via-slate-900/20 to-transparent', color: '#64748b' },
  intensity: { label: 'Intensity Training', gradient: 'from-red-600/30 via-red-900/20 to-transparent', color: '#ef4444' },
}

export default async function ClassBookingPage({
  params,
}: {
  params: Promise<{ slug: string; groupId: string }>
}) {
  const { slug, groupId } = await params
  const supabase = createPublicClient()

  // Get org
  const { data: org } = await supabase
    .from('organisations')
    .select('*')
    .ilike('slug', slug)
    .single()

  if (!org) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#060606] text-white">
        <div className="text-center">
          <h1 className="text-2xl font-bold mb-2">Academy Not Found</h1>
          <p className="text-white/50">This page doesn&apos;t exist.</p>
        </div>
      </div>
    )
  }

  // Get the specific class with new fields
  const { data: group } = await supabase
    .from('training_groups')
    .select('id, name, day_of_week, time_slot, location, max_capacity, age_group, description, price_per_session, trial_price, class_type, short_description, long_description, benefits, suitable_for, what_to_bring, image_url, is_featured, term_id, coach:profiles!training_groups_coach_id_fkey(full_name)')
    .eq('id', groupId)
    .eq('organisation_id', org.id)
    .eq('is_published', true) // migration 103 — unpublished => no row => "Class Not Found"
    .single()

  // Phase 1B — fetch the class's term (if any) for display alongside dates.
  // Anon SELECT policy on terms (migration 092) is gated to published orgs.
  type ClassTermRow = { id: string; name: string; start_date: string; end_date: string; parent_message: string | null }
  let classTerm: ClassTermRow | null = null
  const classTermId = (group as unknown as { term_id?: string | null } | null)?.term_id ?? null
  if (classTermId) {
    const { data: termRow } = await supabase
      .from('terms')
      .select('id, name, start_date, end_date, parent_message')
      .eq('id', classTermId)
      .maybeSingle()
    classTerm = (termRow as ClassTermRow | null) ?? null
  }

  if (!group) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#060606] text-white">
        <div className="text-center">
          <h1 className="text-2xl font-bold mb-2">Class Not Found</h1>
          <p className="text-white/50 mb-4">This class doesn&apos;t exist or has been removed.</p>
          <Link href={`/book/${slug}`} className="text-[#4ecde6] underline">
            View all classes &rarr;
          </Link>
        </div>
      </div>
    )
  }

  // Get enrolment count for capacity. Includes 'pending' (Stage 3 future-start
  // enrolments that haven't activated yet) — the seat IS reserved at signup
  // even if billing is deferred. Booking gate separately blocks bookings
  // before activates_on so spotsLeft stays honest without over-granting access.
  //
  // ─── 078 — same RPC-based pattern as the parent /book/[slug] page.
  // Anon-callable, returns aggregates only, doesn't reopen RLS on
  // enrolments. We pick the row for THIS group out of the org's seat
  // count list (single round-trip, same cost as the previous direct
  // count query — the RPC body is one aggregate query).
  const { data: seatCounts } = await supabase
    .rpc('get_group_seat_counts', { p_org_id: org.id })
  const seatRow = (seatCounts || []).find((r: { group_id: string }) => r.group_id === groupId) as { seat_count: number | string } | undefined
  const count = seatRow ? Number(seatRow.seat_count) || 0 : 0

  // STRICT MATCHING — no crossover between plan tiers:
  // 1. If this class has class-specific plans (training_group_id = this class), use ONLY those.
  // 2. Else if class has a class_type set, use ONLY plans matching that class_type.
  // 3. Else (untyped class) fall back to truly org-wide plans (both fields null).
  // This prevents generic group-session plans showing on a 1-2-1 class etc.
  const classTypeRaw = group.class_type as string | null
  const hasClassType = !!classTypeRaw

  // Which plan are most families actually on? Used for the "Most Popular"
  // badge below. A claim about other parents' choices should be true, so this
  // counts live memberships and shows nothing when there is nothing to count.
  const { data: popularityRows } = await supabase
    .from('subscriptions')
    .select('plan_id')
    .eq('organisation_id', (org as Record<string, unknown>).id as string)
    .in('status', ['active', 'trialing'])
    .limit(2000)
  const popularity = new Map<string, number>()
  for (const r of popularityRows || []) {
    const id = (r as { plan_id: string | null }).plan_id
    if (id) popularity.set(id, (popularity.get(id) || 0) + 1)
  }

  const { data: classPlans } = await supabase
    .from('subscription_plans')
    .select('id, name, amount, interval, sessions_per_week, is_active, training_group_id, class_type')
    .eq('organisation_id', org.id)
    .eq('active', true)
    .eq('training_group_id', groupId)
    .order('amount', { ascending: true })

  let plans = classPlans && classPlans.length > 0 ? classPlans : null

  if (!plans && hasClassType) {
    // Typed class → prefer plans matching that class_type.
    const { data: typePlans } = await supabase
      .from('subscription_plans')
      .select('id, name, amount, interval, sessions_per_week, is_active, training_group_id, class_type')
      .eq('organisation_id', org.id)
      .eq('active', true)
      .eq('class_type', classTypeRaw)
      .is('training_group_id', null)
      .order('amount', { ascending: true })
    plans = typePlans && typePlans.length > 0 ? typePlans : null
  }

  if (!plans) {
    // Fallback: generic org-wide plans (both fields null). Fires for untyped
    // classes AND typed classes that have no dedicated plan yet — so a class is
    // never left unbookable. A class-specific or class-type plan always wins
    // over this when one exists.
    const { data: orgPlans } = await supabase
      .from('subscription_plans')
      .select('id, name, amount, interval, sessions_per_week, is_active, training_group_id, class_type')
      .eq('organisation_id', org.id)
      .eq('active', true)
      .is('training_group_id', null)
      .is('class_type', null)
      .order('amount', { ascending: true })
    plans = orgPlans || []
  }

  const enrolled = count || 0
  const capacity = group.max_capacity ?? 20
  const spotsLeft = capacity - enrolled
  const isFull = spotsLeft <= 0
  const coach = group.coach as unknown as { full_name: string } | null
  // The clear leader among the plans shown on THIS class. Ties, or nobody
  // subscribed at all, mean no badge — better silent than invented.
  const popularPlanId = (() => {
    const ranked = (plans || [])
      .map((p) => ({ id: p.id as string, n: popularity.get(p.id as string) || 0 }))
      .sort((a, b) => b.n - a.n)
    if (!ranked.length || ranked[0].n === 0) return null
    if (ranked.length > 1 && ranked[1].n === ranked[0].n) return null
    return ranked[0].id
  })()

  const primaryColor = brandOnDark(org.primary_color as string | null)
  const price = group.price_per_session as number | null
  const rawTrialPrice = group.trial_price as number | null
  const classType = (group.class_type as string) || 'group'
  // 1-2-1 / 2-1 / intensity are inherently paid sessions — they must never
  // advertise a free trial even if trial_price was left blank by the academy.
  const paidOnlyClass = ['1-2-1', '2-1', 'intensity'].includes(classType)
  // If a paid-only class has no explicit trial_price but DOES have a
  // per-session price, use that as the trial price — a £30 single 1-2-1 is
  // a fair trial fee. Beats hiding the CTA entirely.
  const effectiveTrialPrice =
    rawTrialPrice != null && Number(rawTrialPrice) > 0
      ? Number(rawTrialPrice)
      : paidOnlyClass && price != null && Number(price) > 0
        ? Number(price)
        : null
  const trialPrice = effectiveTrialPrice
  const hasPaidTrial = trialPrice != null && trialPrice > 0
  // Trial CTA hidden only when paid-only and we couldn't even derive a price.
  const showTrialCta = hasPaidTrial || !paidOnlyClass
  const typeConfig = CLASS_TYPE_CONFIG[classType] || CLASS_TYPE_CONFIG.group
  const shortDesc = group.short_description as string | null
  const longDesc = group.long_description as string | null
  const benefits = group.benefits as string[] | null
  const suitableFor = group.suitable_for as string | null
  const whatToBring = group.what_to_bring as string | null
  const imageUrl = group.image_url as string | null
  const description = longDesc || (group.description as string | null)

  return (
    <div className="min-h-screen bg-[#060606] text-white">
      {/* Nav */}
      <nav className="glass-dark border-b border-white/[0.06] sticky top-0 z-50 backdrop-blur-md bg-[#060606]/80">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
          <Link href={`/book/${slug}`} className="flex items-center gap-2 text-white/60 hover:text-white transition-colors text-sm">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
            All Classes
          </Link>
          <div className="flex items-center gap-3">
            <ShareButton name={group.name} />
            <span className="text-sm font-semibold" style={{ color: primaryColor }}>{org.name}</span>
          </div>
        </div>
      </nav>

      {/* Hero */}
      <div className="relative overflow-hidden">
        {/* Background image or gradient */}
        {imageUrl ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={imageUrl} alt="" className="absolute inset-0 w-full h-full object-cover" />
            <div className="absolute inset-0 bg-gradient-to-b from-[#060606]/70 via-[#060606]/60 to-[#060606]" />
          </>
        ) : (
          <>
            <div className="absolute inset-0 bg-gradient-to-br from-[#060606] via-[#0f172a] to-[#060606]" />
            <div className={`absolute inset-0 bg-gradient-to-br ${typeConfig.gradient}`} />
            <div className="absolute top-10 left-1/4 w-[400px] h-[400px] rounded-full blur-[150px]" style={{ background: `${primaryColor}15` }} />
          </>
        )}

        <div className="relative max-w-3xl mx-auto px-4 sm:px-6 pt-8 sm:pt-16 pb-6 sm:pb-12 text-center">
          {/* Class type badge */}
          <div className="inline-flex flex-wrap items-center justify-center gap-2 mb-3 sm:mb-4">
            <span
              className="px-3 py-1 rounded-full text-[11px] sm:text-xs font-semibold uppercase tracking-wider border"
              style={{ borderColor: `${typeConfig.color}50`, color: typeConfig.color, background: `${typeConfig.color}15` }}
            >
              {typeConfig.label}
            </span>
            {group.age_group && (
              <span
                className="px-3 py-1 rounded-full text-[11px] sm:text-xs font-semibold uppercase tracking-wider border"
                style={{ borderColor: `${primaryColor}40`, color: primaryColor, background: `${primaryColor}10` }}
              >
                {group.age_group as string}
              </span>
            )}
          </div>

          <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight mb-2 sm:mb-3">{group.name}</h1>

          {shortDesc && (
            <p className="text-sm sm:text-lg text-white/60 max-w-xl mx-auto leading-relaxed mb-3 sm:mb-4">{shortDesc}</p>
          )}

          {/* Quick info pills */}
          <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3 text-white/50 text-xs sm:text-sm">
            {group.day_of_week && (
              <span className="flex items-center gap-1.5 bg-white/[0.06] px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-full">
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><rect x="3" y="4" width="18" height="18" rx="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" /></svg>
                <span className="font-medium text-white/70">{group.day_of_week}</span>
              </span>
            )}
            {group.time_slot && (
              <span className="flex items-center gap-1.5 bg-white/[0.06] px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-full">
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" /></svg>
                <span className="font-medium text-white/70">{group.time_slot}</span>
              </span>
            )}
            {group.location && (
              <span className="flex items-center gap-1.5 bg-white/[0.06] px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-full">
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M17.657 16.657L13.414 20.9a2 2 0 01-2.828 0l-4.243-4.243a8 8 0 1111.314 0z" /><path strokeLinecap="round" strokeLinejoin="round" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
                <span className="font-medium text-white/70">{group.location}</span>
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Main content */}
      <div className="max-w-3xl mx-auto px-4 sm:px-6 pb-20">
        {/* Details Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3 mb-6 sm:mb-10">
          {group.day_of_week && (
            <div className="bg-white/[0.03] border border-white/[0.06] rounded-2xl p-4">
              <div className="text-[10px] uppercase tracking-wider text-white/30 mb-1">Day &amp; Time</div>
              <div className="text-sm font-bold">{group.day_of_week}</div>
              {group.time_slot && <div className="text-xs text-white/50 mt-0.5">{group.time_slot}</div>}
            </div>
          )}
          {group.location && (
            <div className="bg-white/[0.03] border border-white/[0.06] rounded-2xl p-4">
              <div className="text-[10px] uppercase tracking-wider text-white/30 mb-1">Location</div>
              <div className="text-sm font-bold">{group.location}</div>
            </div>
          )}
          {group.age_group && (
            <div className="bg-white/[0.03] border border-white/[0.06] rounded-2xl p-4">
              <div className="text-[10px] uppercase tracking-wider text-white/30 mb-1">Age Group</div>
              <div className="text-sm font-bold">{group.age_group as string}</div>
            </div>
          )}
          {coach?.full_name && (
            <div className="bg-white/[0.03] border border-white/[0.06] rounded-2xl p-4">
              <div className="text-[10px] uppercase tracking-wider text-white/30 mb-1">Coach</div>
              <div className="text-sm font-bold">{coach.full_name}</div>
            </div>
          )}
          <div className="bg-white/[0.03] border border-white/[0.06] rounded-2xl p-3 sm:p-4">
            <div className="text-[10px] uppercase tracking-wider text-white/30 mb-1">Capacity</div>
            <div className="text-sm font-bold" style={{ color: isFull ? '#ef4444' : spotsLeft <= 3 ? '#f97316' : primaryColor }}>
              {isFull ? 'FULL' : `${spotsLeft} spots left`}
            </div>
            <div className="text-xs text-white/40 mt-0.5">{enrolled}/{capacity} enrolled</div>
          </div>
          {price != null && Number(price) > 0 && (
            <div className="bg-white/[0.03] border border-white/[0.06] rounded-2xl p-3 sm:p-4">
              <div className="text-[10px] uppercase tracking-wider text-white/30 mb-1">Price</div>
              <div className="text-base font-extrabold text-white">
                &pound;{Number(price).toFixed(2)}
              </div>
              <div className="text-xs text-white/40 mt-0.5">per session</div>
            </div>
          )}
        </div>

        {/* Capacity bar */}
        <div className="mb-6 sm:mb-10">
          <div className="flex items-center justify-between text-xs text-white/40 mb-2">
            <span>{enrolled} of {capacity} places filled</span>
            <span>{Math.round((enrolled / capacity) * 100)}%</span>
          </div>
          <div className="w-full bg-white/[0.06] rounded-full h-2.5 sm:h-3">
            <div
              className="h-2.5 sm:h-3 rounded-full transition-all"
              style={{
                width: `${Math.min(100, (enrolled / capacity) * 100)}%`,
                backgroundColor: isFull ? '#ef4444' : spotsLeft <= 3 ? '#f97316' : primaryColor,
              }}
            />
          </div>
        </div>

        {/* Full Description */}
        {description && (
          <div className="mb-6 sm:mb-10">
            <h2 className="text-base sm:text-lg font-bold mb-3 sm:mb-4 flex items-center gap-2">
              <svg className="w-5 h-5" style={{ color: primaryColor }} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
              About This Class
            </h2>
            <div className="bg-white/[0.03] border border-white/[0.06] rounded-2xl p-4 sm:p-6">
              <div className="text-sm sm:text-base text-white/70 leading-relaxed whitespace-pre-line">{description}</div>
            </div>
          </div>
        )}

        {/* Key Benefits */}
        {benefits && benefits.length > 0 && (
          <div className="mb-6 sm:mb-10">
            <h2 className="text-base sm:text-lg font-bold mb-3 sm:mb-4 flex items-center gap-2">
              <svg className="w-5 h-5" style={{ color: primaryColor }} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
              Key Benefits
            </h2>
            <div className="bg-white/[0.03] border border-white/[0.06] rounded-2xl p-4 sm:p-6">
              <ul className="space-y-2.5 sm:space-y-3">
                {benefits.map((benefit, i) => (
                  <li key={i} className="flex items-start gap-3">
                    <svg className="w-5 h-5 mt-0.5 flex-shrink-0" style={{ color: primaryColor }} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                    </svg>
                    <span className="text-sm sm:text-base text-white/70">{benefit}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {/* Suitable For */}
        {suitableFor && (
          <div className="mb-6 sm:mb-10">
            <h2 className="text-base sm:text-lg font-bold mb-3 sm:mb-4 flex items-center gap-2">
              <svg className="w-5 h-5" style={{ color: primaryColor }} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" /></svg>
              Suitable For
            </h2>
            <div className="bg-white/[0.03] border border-white/[0.06] rounded-2xl p-4 sm:p-6">
              <p className="text-sm sm:text-base text-white/70 leading-relaxed">{suitableFor}</p>
            </div>
          </div>
        )}

        {/* What to Bring */}
        {whatToBring && (
          <div className="mb-6 sm:mb-10">
            <h2 className="text-base sm:text-lg font-bold mb-3 sm:mb-4 flex items-center gap-2">
              <svg className="w-5 h-5" style={{ color: primaryColor }} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z" /></svg>
              What to Bring
            </h2>
            <div className="bg-white/[0.03] border border-white/[0.06] rounded-2xl p-4 sm:p-6">
              <p className="text-sm sm:text-base text-white/70 leading-relaxed">{whatToBring}</p>
            </div>
          </div>
        )}

        {/* Phase 1B — Term block (only when class has a term) */}
        {classTerm && (
          <div className="mb-6 sm:mb-10">
            <TermInfo
              name={classTerm.name}
              start_date={classTerm.start_date}
              end_date={classTerm.end_date}
              parent_message={classTerm.parent_message}
            />
          </div>
        )}

        {/* Pricing Plans */}
        {plans && plans.length > 0 && (
          <div className="mb-6 sm:mb-10">
            <h2 className="text-base sm:text-lg font-bold mb-3 sm:mb-4 flex items-center gap-2">
              <svg className="w-5 h-5" style={{ color: primaryColor }} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
              Pricing Plans
            </h2>
            <p className="-mt-1.5 mb-3 text-xs sm:text-sm">
              <a href="/help/parents#booking" target="_blank" rel="noopener" data-testid="how-to-videos-link" className="font-semibold underline underline-offset-2 opacity-70 hover:opacity-100">First time booking? Watch how it works (30 seconds)</a>
            </p>
            <div className="grid gap-3">
              {plans.map((plan, i) => {
                const amount = Number(plan.amount)
                const qEnabled = isQuarterlyEnabledForOrg((org as Record<string, unknown>).id as string, (org as Record<string, unknown>).quarterly_billing_enabled as boolean | null | undefined)
                const qPercent = Math.max(0, Math.min(50, Number((org as Record<string, unknown>).quarterly_discount_percent ?? 10)))
                const showQuarterly = qEnabled && qPercent > 0
                const quarterlyAmount = Math.round(amount * 3 * (1 - qPercent / 100) * 100) / 100
                const quarterlySaving = Math.round(amount * 3 * (qPercent / 100) * 100) / 100
                // "Most Popular" used to be `i === Math.floor(plans.length / 2)`
                // — the middle plan by list position, which says nothing about
                // what anyone actually buys. Plans are ordered cheapest-first,
                // so at Gold & Gray it landed on the £182 two-child bundle and
                // badged it to parents booking one child.
                // Now it is the plan most families are genuinely on, and no
                // badge at all when nobody is on any of them.
                const isPopular = plan.id === popularPlanId
                return (
                  <div
                    key={plan.id}
                    className={`relative bg-white/[0.03] border rounded-2xl p-4 sm:p-5 transition-all hover:bg-white/[0.05] ${
                      isPopular ? 'border-[color:var(--accent)] ring-1 ring-[color:var(--accent)]/20' : 'border-white/[0.08]'
                    }`}
                    style={isPopular ? { borderColor: `${primaryColor}60`, ['--accent' as string]: primaryColor } : undefined}
                  >
                    {isPopular && (
                      <span
                        className="absolute -top-2.5 left-4 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider"
                        style={{ backgroundColor: primaryColor, color: '#0a0a0a' }}
                      >
                        Most Popular
                      </span>
                    )}
                    <div className="flex items-center justify-between mb-3 sm:mb-4 gap-3">
                      <div className="min-w-0">
                        <h3 className="font-bold text-sm sm:text-base">{plan.name}</h3>
                        <p className="text-xs text-white/40 mt-0.5">
                          {(!plan.sessions_per_week || Number(plan.sessions_per_week) >= 7)
                            ? 'Unlimited sessions'
                            : `${plan.sessions_per_week} session${Number(plan.sessions_per_week) === 1 ? '' : 's'} per week`}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="flex items-baseline justify-end gap-1">
                          <span className="text-2xl sm:text-4xl font-extrabold text-white">&pound;{amount.toFixed(0)}</span>
                          <span className="text-xs text-white/50">/month</span>
                        </div>
                        {showQuarterly && (
                          <div className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300">
                            <span className="text-[10px] font-bold uppercase tracking-wider">Save &pound;{quarterlySaving.toFixed(0)}</span>
                            <span className="text-[10px] opacity-80">· &pound;{quarterlyAmount.toFixed(0)} for 3 months</span>
                          </div>
                        )}
                      </div>
                    </div>
                    {/* Prominent Subscribe button — always white for guaranteed contrast,
                        with brand-color glow for academy branding.
                        Routes through the quick-book flow so the StartDatePicker
                        is reachable on the primary parent journey. The picker
                        determines whether the dispatch lands on Stage 2
                        (immediate prorated) or Stage 3 (future setup mode). */}
                    {/* A full class: no Subscribe, only the waiting list below (CFC INTRO, 19 Oct 2026). */}
                    {!isFull && <Link
                      href={`/book/${slug}/class/${groupId}/quick-book?plan=${plan.id}&billing=monthly`}
                      className="relative block w-full text-center py-4 sm:py-5 rounded-xl font-extrabold text-base sm:text-lg transition-all hover:scale-[1.03] active:scale-[0.97] hover:brightness-110 overflow-hidden"
                      style={{
                        background: `linear-gradient(135deg, #ffffff 0%, #e8f9fc 100%)`,
                        color: '#0a0a0a',
                        boxShadow: isPopular
                          ? `0 12px 48px ${primaryColor}80, 0 0 0 3px ${primaryColor}, inset 0 -3px 0 rgba(0,0,0,0.08)`
                          : `0 8px 32px ${primaryColor}50, 0 0 0 2px ${primaryColor}80, inset 0 -3px 0 rgba(0,0,0,0.06)`,
                      }}
                    >
                      <span className="relative z-10">Subscribe Now &rarr;</span>
                    </Link>}
                  </div>
                )
              })}
            </div>
            {(() => {
              const qEnabled = isQuarterlyEnabledForOrg((org as Record<string, unknown>).id as string, (org as Record<string, unknown>).quarterly_billing_enabled as boolean | null | undefined)
              const qPercent = Number((org as Record<string, unknown>).quarterly_discount_percent ?? 10)
              if (!qEnabled || qPercent <= 0) return null
              return (
                <p className="text-center text-xs text-white/30 mt-3">
                  Pay monthly or save {Math.round(qPercent)}% with quarterly billing
                </p>
              )
            })()}
          </div>
        )}

        {/* CTAs — only show "Sign Up & Book" when no plans exist (otherwise per-plan Subscribe buttons handle it)
            OR when the class is full (so parent can join waitlist). Always show free trial. */}
        <div className="space-y-3 mb-6 sm:mb-10">
          {isFull ? (
            /* Real Join Waitlist flow — checks auth, inserts a waitlist row,
               shows current position. Replaces the old "fake" link that
               just dropped people in signup with no waitlist outcome. */
            <div id="waitlist"><ClassWaitlistCTA groupId={groupId} slug={slug} primaryColor={primaryColor} /></div>
          ) : (!plans || plans.length === 0) ? (
            <Link
              href={`/book/${slug}/class/${groupId}/quick-book`}
              className="block w-full text-center py-4 sm:py-5 rounded-2xl font-extrabold text-base sm:text-xl transition-all hover:scale-[1.02] active:scale-[0.98]"
              style={{
                backgroundColor: primaryColor,
                color: '#0a0a0a',
                boxShadow: `0 10px 40px ${primaryColor}80, 0 0 0 3px ${primaryColor}30`,
              }}
            >
              Sign Up &amp; Book This Class &rarr;
            </Link>
          ) : null}

          {/* A full class: waiting list only, no trial on top (CFC INTRO, 19 Oct 2026: 7 for 6 places). */}
          {showTrialCta && !isFull && (
            <Link
              href={hasPaidTrial ? `/book/${slug}/class/${groupId}/trial/paid` : `/book/${slug}/trial/quick?class=${groupId}`}
              className="block w-full text-center py-4 sm:py-5 rounded-2xl font-extrabold text-base sm:text-xl transition-all hover:scale-[1.02] active:scale-[0.98] hover:brightness-110"
              style={{
                background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                color: '#ffffff',
                boxShadow: '0 10px 40px rgba(16, 185, 129, 0.5), 0 0 0 3px rgba(16, 185, 129, 0.2)',
              }}
            >
              <span className="inline-flex items-center gap-2 sm:gap-2.5">
                <svg className="w-5 h-5 sm:w-6 sm:h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z" />
                </svg>
                {hasPaidTrial ? `Try a Session — £${Number(trialPrice).toFixed(2)}` : 'Try a Free Session First'}
              </span>
              <span className="block text-[11px] sm:text-xs font-medium text-white/80 mt-1">
                {hasPaidTrial ? 'One session, no commitment to subscribe' : 'No account needed · 20-second sign-up'}
              </span>
            </Link>
          )}
        </div>

        {/* Academy info */}
        <div className="pt-6 sm:pt-8 border-t border-white/[0.06] text-center">
          <p className="text-white/30 text-sm mb-3">Part of</p>
          <Link
            href={`/book/${slug}`}
            className="inline-flex items-center gap-2 text-white/60 hover:text-white transition-colors"
          >
            <span className="text-lg font-bold">{org.name}</span>
            <span className="text-xs">&rarr;</span>
          </Link>
          {(org.contact_email || org.contact_phone) && (
            <div className="flex flex-wrap gap-4 justify-center mt-3 text-xs text-white/30">
              {org.contact_email && (
                <span className="flex items-center gap-1">
                  <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" /></svg>
                  {org.contact_email}
                </span>
              )}
              {org.contact_phone && (
                <span className="flex items-center gap-1">
                  <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" /></svg>
                  {org.contact_phone}
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Sticky Mobile CTA Bar */}
      <StickyBookBar
        href={isFull ? `/auth/signup?org=${slug}&class=${groupId}` : `/book/${slug}/class/${groupId}/quick-book`}
        label={isFull ? 'Join Waitlist' : 'Book Now'}
        price={plans && plans.length > 0 ? `\u00A3${Number(plans[0].amount).toFixed(0)}` : (price != null && Number(price) > 0 ? `\u00A3${Number(price).toFixed(0)}` : null)}
        primaryColor={primaryColor}
        isFull={isFull}
      />

      {/* Footer */}
      <footer className="border-t border-white/[0.06] py-6 text-center text-xs text-white/20 pb-24 md:pb-6">
        Powered by Player Portal
      </footer>
    </div>
  )
}
