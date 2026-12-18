import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
// Auth-contamination fix — pure anon client for public booking reads.
// See src/lib/supabase/public.ts for the full reasoning.
import { createPublicClient } from '@/lib/supabase/public'
import Link from 'next/link'
import type { Metadata } from 'next'
import PricingToggle from './PricingToggle'
import EnquiryButton from './EnquiryButton'
import { isQuarterlyEnabledForOrg } from '@/lib/quarterly-billing'
import BookingPageHero from '@/components/BookingPageHero'
import TermInfo from '@/components/TermInfo'
import GroupedClassList from './GroupedClassList'
import PremiumBookingView, { type PremiumClassCard } from './PremiumBookingView'
import { PALETTE_ICON_PATHS } from '@/components/ui/PaletteIcon'
import AcademyPixel from '@/components/AcademyPixel'
import { isPremiumBookingOrg } from '@/lib/premium-booking'
import TidyClassList from './TidyClassList'
import { isTidyBookingOrg } from '@/lib/tidy-booking'
import { classesForProgramme, programmeTitle } from '@/lib/programme-filter'
import { brandOnDark } from '@/lib/brand-colour'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>
}): Promise<Metadata> {
  const { slug } = await params
  // Auth-contamination fix — metadata read uses the pure-anon client so
  // the page renders the correct academy regardless of viewer session.
  const supabase = createPublicClient()
  const { data: org } = await supabase
    .from('organisations')
    .select('name, description, logo_url')
    .ilike('slug', slug)
    .single()

  const title = org ? `${org.name} — Book Sessions` : 'Book Sessions'
  const description = org?.description || 'Professional football coaching for all ages and abilities. Book your sessions online.'

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: 'website',
      ...(org?.logo_url ? { images: [{ url: org.logo_url }] } : {}),
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
    },
  }
}

const CLASS_TYPE_CONFIG: Record<string, { label: string; gradient: string; color: string; icon: string }> = {
  group: { label: 'Group', gradient: 'from-blue-600 to-blue-900', color: '#3b82f6', icon: '&#9917;' },
  small_group: { label: 'Small Group', gradient: 'from-purple-600 to-purple-900', color: '#a855f7', icon: '&#127942;' },
  '1-2-1': { label: '1-2-1', gradient: 'from-amber-500 to-amber-800', color: '#f59e0b', icon: '&#11088;' },
  '2-1': { label: '2-1 Pair', gradient: 'from-orange-500 to-orange-800', color: '#f97316', icon: '&#129309;' },
  gk: { label: 'Goalkeeper', gradient: 'from-yellow-500 to-yellow-800', color: '#eab308', icon: '&#129349;' },
  soccer_tots: { label: 'Soccer Tots', gradient: 'from-pink-500 to-pink-800', color: '#ec4899', icon: '&#127880;' },
  academy: { label: 'Academy', gradient: 'from-indigo-600 to-indigo-900', color: '#6366f1', icon: '&#127941;' },
  accelerator: { label: 'Accelerator', gradient: 'from-rose-600 to-rose-900', color: '#f43f5e', icon: '&#128640;' },
  elite: { label: 'Elite', gradient: 'from-violet-600 to-violet-900', color: '#8b5cf6', icon: '&#128081;' },
  camp: { label: 'Camp', gradient: 'from-green-600 to-green-900', color: '#22c55e', icon: '&#127957;' },
  trial: { label: 'Trial', gradient: 'from-cyan-600 to-cyan-900', color: '#06b6d4', icon: '&#127919;' },
  girls: { label: 'Girls Only', gradient: 'from-fuchsia-600 to-fuchsia-900', color: '#d946ef', icon: '&#9734;' },
  adults: { label: 'Adults', gradient: 'from-slate-600 to-slate-800', color: '#64748b', icon: '&#127939;' },
  intensity: { label: 'Intensity', gradient: 'from-red-600 to-red-900', color: '#ef4444', icon: '&#128293;' },
}

export default async function PublicBookingPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams?: Promise<Record<string, string | string[] | undefined>>
}) {
  const { slug } = await params
  // Trial Conversion 1A — Phase 3: read attribution params from the
  // personalised email links (?trial=<id>&email=<encoded>). Used below
  // once the org is loaded to write an attribution row that the webhook
  // auto-link consumes as the primary trial-match key.
  const sp = (await searchParams) || {}
  const incomingTrialId = typeof sp.trial === 'string' ? sp.trial : null
  const incomingEmailParam = typeof sp.email === 'string' ? sp.email : null
  // Auth-aware client — used ONLY for the owner-preview check below
  // (needs the viewer's session to identify them as the academy's own
  // admin/coach). Every other read on this page goes through the
  // pure-anon `publicSupabase` so a logged-in cross-org viewer doesn't
  // get auth-contaminated zero-row results from the *_select_own_org
  // RLS branch.
  const supabase = await createClient()
  const publicSupabase = createPublicClient()

  const { data: org } = await publicSupabase
    .from('organisations')
    .select('*')
    .ilike('slug', slug)
    .single()

  if (!org) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-surface">
        <div className="text-center">
          <h1 className="text-2xl font-bold mb-2">Academy Not Found</h1>
          <p className="text-text-light">This booking page doesn&apos;t exist.</p>
        </div>
      </div>
    )
  }

  // ─── Trial Conversion 1A — Phase 3: write attribution row ──────────
  // When a parent arrives via the personalised email link
  // (/book/[slug]?trial=<id>&email=<encoded>), we record the (trial,
  // email, org) tuple so the Stripe webhook auto-link can match the
  // resulting subscription back to THIS specific trial — not just any
  // recent trial with the same email.
  //
  // Fire-and-forget: failures are logged but never block the page
  // render. We verify the trial belongs to THIS org before writing
  // (prevents URL-crafting from creating cross-org attributions).
  if (incomingTrialId && incomingEmailParam) {
    try {
      const sb = createServiceClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.SUPABASE_SERVICE_ROLE_KEY!,
      )
      const { data: trial } = await sb
        .from('trial_bookings')
        .select('id, organisation_id, parent_email, converted')
        .eq('id', incomingTrialId)
        .maybeSingle()
      if (
        trial &&
        trial.organisation_id === org.id &&
        !trial.converted &&
        trial.parent_email?.toLowerCase() === incomingEmailParam.toLowerCase()
      ) {
        await sb.from('trial_signup_attributions').insert({
          trial_booking_id: trial.id,
          parent_email: incomingEmailParam.toLowerCase(),
          organisation_id: org.id,
        })
      }
    } catch (err) {
      console.error('[trial_attribution_write_failed]', {
        slug,
        incomingTrialId,
        error: err instanceof Error ? err.message : String(err),
      })
    }
  }

  // ─── Publish gate (hybrid go-live model) ───
  // Academies set up free during their trial, but their public booking page
  // isn't bookable until they "go live" (subscribe to a platform plan).
  // The academy's own admin can still preview it (shown a banner); the public
  // sees a friendly "coming soon" instead.
  const isPublished = org.is_published !== false || !!org.pilot
  let isOwnerPreview = false
  if (!isPublished) {
    const { data: { user } } = await supabase.auth.getUser()
    if (user) {
      const { data: viewerProfile } = await supabase
        .from('profiles')
        .select('organisation_id, role')
        .eq('id', user.id)
        .single()
      isOwnerPreview =
        viewerProfile?.organisation_id === org.id &&
        ['admin', 'coach'].includes((viewerProfile?.role as string) || '')
    }
    if (!isOwnerPreview) {
      const primary = brandOnDark(org.primary_color as string | null)
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#060606] text-white px-4">
          <div
            className="fixed inset-x-0 top-0 h-64 opacity-30 pointer-events-none"
            style={{ background: `radial-gradient(ellipse at top, ${primary}40 0%, transparent 60%)` }}
          />
          <div className="relative text-center max-w-md">
            {org.logo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={org.logo_url as string} alt={org.name as string} className="w-16 h-16 rounded-2xl object-cover mx-auto mb-4 bg-[#1a1a1a]" />
            ) : null}
            <h1 className="text-2xl sm:text-3xl font-extrabold mb-2">{org.name}</h1>
            <p className="text-white/60 text-sm sm:text-base">
              This academy isn&apos;t taking online bookings just yet. Check back soon!
            </p>
          </div>
        </div>
      )
    }
  }

  // is_published gate (migration 103): hide classes an admin has unpublished.
  // HISTORY: an earlier patch added this filter BEFORE the column existed,
  // which errored the query -> zero rows -> every academy's Weekly Classes
  // section went blank. Safe now only because 103 added the column with
  // DEFAULT true (so every existing class stays visible). This filter and the
  // migration must ship together, migration first.
  const { data: groups } = await publicSupabase
    .from('training_groups')
    .select('id, name, day_of_week, time_slot, location, max_capacity, coach:profiles!training_groups_coach_id_fkey(full_name), class_type, is_featured, price_per_session, trial_price, age_group, short_description, image_url, term_id')
    .eq('organisation_id', org.id)
    .eq('is_published', true)
    .order('name')

  // Phase 1B — fetch terms for the org so class cards can render term info
  // when a class has term_id set. Anon SELECT policy on terms (migration 092)
  // gates this to published orgs only.
  const { data: termsForBooking } = await publicSupabase
    .from('terms')
    .select('id, name, start_date, end_date, parent_message')
    .eq('organisation_id', org.id)
  const termById = new Map<string, { id: string; name: string; start_date: string; end_date: string; parent_message: string | null }>()
  for (const t of (termsForBooking || []) as Array<{ id: string; name: string; start_date: string; end_date: string; parent_message: string | null }>) {
    termById.set(t.id, t)
  }

  // Trial copy is deliberately NEUTRAL — never "free", never "no payment".
  // Academies mix free and paid trials per class (G&G's 1-2-1 trials are £48;
  // Jamie's are £15), and the old conditional word-swap still leaked "free"
  // through several hardcoded strings. The class page / trial form shows the
  // actual price (if any) at booking time — the CTAs just invite the trial.
  const trialWord = 'Trial'

  // Does this academy actually offer a FREE trial on any class? Only classes
  // with no trial price (and not a paid-only type) qualify. If none do, every
  // trial link on this page goes to the class list — where each class shows
  // its real trial price — and nothing here says or implies "free". An
  // academy pricing every trial at £2.50 was previously sent to a page
  // headed "100% Free · Book a Free Trial".
  const PAID_ONLY_TRIAL_TYPES = ['1-2-1', '2-1', 'intensity']
  const trialPrices = (groups || []).map((g) => Number((g as { trial_price?: number | null }).trial_price ?? 0))
  const offersFreeTrial = (groups || []).some(
    (g, i) => trialPrices[i] <= 0 && !PAID_ONLY_TRIAL_TYPES.includes(((g as { class_type?: string | null }).class_type as string) || ''),
  )
  const paidTrialPrices = trialPrices.filter((p) => p > 0)
  const minTrialPrice = paidTrialPrices.length ? Math.min(...paidTrialPrices) : null
  const faqs = resolveBookingFaqs((org as { booking_faqs?: unknown }).booking_faqs)
  const trialHref = offersFreeTrial ? `/book/${slug}/trial/quick` : '#classes'
  const trialSubtitle = offersFreeTrial
    ? 'No account needed. Takes 20 seconds to book.'
    : minTrialPrice != null
      ? `Trial sessions from £${minTrialPrice % 1 === 0 ? minTrialPrice : minTrialPrice.toFixed(2)} — pick a class below and choose "Trial".`
      : 'Pick a class below to book a trial session.'

  // Class-card capacity counts include 'pending' (Stage 3 future-start) so
  // the seat is reserved at signup even before billing activates. Booking
  // gate enforces activates_on separately so this doesn't over-grant access.
  //
  // ─── 078 — use the SECURITY DEFINER RPC instead of direct enrolments
  // SELECT. The booking page server component runs under the anon role
  // (NEXT_PUBLIC_SUPABASE_ANON_KEY), and 077b restricted enrolments
  // SELECT to authenticated only. A direct query returned 0 rows for
  // every group, displaying every class as having full max_capacity
  // available — including the full ones. The RPC bypasses RLS and
  // returns ONLY (group_id, seat_count) aggregates, exposing no PII.
  const groupIds = (groups || []).map((g) => g.id)
  const { data: seatCounts } = await publicSupabase
    .rpc('get_group_seat_counts', { p_org_id: org.id })

  const countByGroup = new Map<string, number>()
  for (const row of (seatCounts || []) as Array<{ group_id: string; seat_count: number | string }>) {
    if (row.group_id && groupIds.includes(row.group_id)) {
      countByGroup.set(row.group_id, Number(row.seat_count) || 0)
    }
  }

  // Anon-safe player count for the hero trust badge. The direct enrolments
  // count below (parentCount) is RLS-zeroed for anonymous and cross-org
  // viewers (077b), which made EVERY academy's hero show "Newly launched ·
  // Be one of the first" to actual parents — even Jamie Allan at 105 players.
  // The 078 seat-count RPC is already fetched above, is org-scoped inside
  // the function, and exposes aggregates only — summing it gives visitors
  // the real number. Same seats-not-distinct-players semantics as
  // parentCount, so the badge's meaning is unchanged.
  const anonVisiblePlayers = [...countByGroup.values()].reduce((a, b) => a + b, 0)

  // Fetch ALL active plans for the org (we need them to show prices on class cards too)
  const { data: allPlans } = await publicSupabase
    .from('subscription_plans')
    .select('*')
    .eq('organisation_id', org.id)
    .eq('active', true)
    .order('sort_order')

  // Org-wide plans only (for the academy-level PricingToggle section)
  const rawPlans = (allPlans || []).filter(p => p.training_group_id === null && p.class_type === null)

  // Dedupe by (amount + sessions_per_week) to collapse semantic duplicates
  const seenKeys = new Set<string>()
  const plans = rawPlans.filter((p) => {
    const key = `${Number(p.amount)}|${p.sessions_per_week ?? ''}`
    if (seenKeys.has(key)) return false
    seenKeys.add(key)
    return true
  })

  // Helper — find the cheapest matching plan for a given class.
  // Cascade: class-specific → class-type → generic (org-wide) fallback.
  //
  // The generic fallback ONLY fires when there's no specific/type plan. This
  // keeps academies that built type-specific plans clean (no generic noise —
  // the original complaint), while ensuring a class is NEVER unbookable: a
  // brand-new academy using only the default generic plans, or a one-off class
  // type with no dedicated plan, still gets a bookable price. Academies can
  // always add a class-type plan later to override the generic price.
  const genericPlans = (allPlans || []).filter(p => p.training_group_id === null && p.class_type === null)
  function findCheapestPlanFor(classId: string, classType: string | null) {
    const candidates = allPlans || []
    const classSpecific = candidates.filter(p => p.training_group_id === classId)
    if (classSpecific.length > 0) {
      return classSpecific.reduce((min, p) => Number(p.amount) < Number(min.amount) ? p : min)
    }
    if (classType) {
      const typeMatched = candidates.filter(p => p.class_type === classType && !p.training_group_id)
      if (typeMatched.length > 0) {
        return typeMatched.reduce((min, p) => Number(p.amount) < Number(min.amount) ? p : min)
      }
    }
    // Fallback: cheapest generic plan, so the class is still bookable.
    if (genericPlans.length > 0) {
      return genericPlans.reduce((min, p) => Number(p.amount) < Number(min.amount) ? p : min)
    }
    return null
  }

  const today = new Date().toISOString().split('T')[0]
  const { data: camps } = await publicSupabase
    .from('camps')
    .select('id')
    .eq('organisation_id', org.id)
    .eq('is_published', true)
    .gte('end_date', today)
    .limit(1)

  const hasCamps = (camps || []).length > 0

  const { data: events } = await publicSupabase
    .from('events')
    .select('*')
    .eq('organisation_id', org.id)
    .eq('active', true)
    .gte('end_date', today)
    .order('start_date')

  // Trust signals: count unique parents and total attendance records.
  // These remain on the cookie-aware client — `enrolments` and
  // `attendance` are 077b-locked to authenticated viewers, and the
  // existing behaviour already returns 0 for anon / cross-org viewers
  // (the trust-signal block hides itself when counts fall under the
  // 5/20 threshold). Switching to anon would unconditionally zero the
  // numbers for same-org admins viewing their own booking page —
  // regression. Leave as-is.
  const { count: parentCount } = await supabase
    .from('enrolments')
    .select('player_id', { count: 'exact', head: true })
    .in('group_id', groupIds)
    .eq('status', 'active')

  const { count: sessionCount } = await supabase
    .from('attendance')
    .select('id', { count: 'exact', head: true })
    .in('group_id', groupIds)

  const DAY_ORDER = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
  const allSortedGroups = [...(groups || [])].sort((a, b) => {
    const aFeat = (a.is_featured as boolean) ? 0 : 1
    const bFeat = (b.is_featured as boolean) ? 0 : 1
    if (aFeat !== bFeat) return aFeat - bFeat
    const dayA = DAY_ORDER.indexOf(a.day_of_week || '')
    const dayB = DAY_ORDER.indexOf(b.day_of_week || '')
    return (dayA === -1 ? 99 : dayA) - (dayB === -1 ? 99 : dayB)
  })
  // One programme only (?programme=goalscorers): the link an academy puts behind an ad.
  // Look only. An unknown programme shows the full page. See src/lib/programme-filter.ts.
  const programmeOnly = classesForProgramme(allSortedGroups, sp.programme)
  const sortedGroups = programmeOnly ?? allSortedGroups
  const programmeName = programmeOnly && typeof sp.programme === 'string' ? programmeTitle(sp.programme) : null

  // brandOnDark: a near-black brand colour vanished on this black page (23 Academy, 18 Dec 2026).
  const primaryColor = brandOnDark(org.primary_color as string | null)
  // Dark text on a light brand colour (Lewis Black's is white), white text on a dark one.
  const textOnBrand = isLightColour(primaryColor) ? '#0a0a0a' : '#ffffff'

  // ── Grouped classes view (busy academies only) ──
  // Above this many classes, one full-size card per bookable slot makes the
  // page a wall (G&G: 52 cards / ~18 screens, 14 of them named "1-2-1").
  // Group into one card per (normalised programme name, term) with the slots
  // as chips. Presentational only: chips link to the same class pages, seat
  // counts come from the same anon-safe countByGroup, and small academies
  // keep the original rich cards below the threshold.
  const GROUPED_VIEW_THRESHOLD = 12
  const useGroupedView = sortedGroups.length > GROUPED_VIEW_THRESHOLD
  // Tidy layout (look only, one academy at a time: src/lib/tidy-booking.ts), or
  // any academy's page previewed with ?look=tidy. It reuses the programme
  // grouping below, so that runs for it too, whatever the class count.
  const useTidy = isTidyBookingOrg(org.id as string) || sp.look === 'tidy'
  type ProgrammeGroupT = import('./GroupedClassList').ProgrammeGroup
  let programmeGroups: ProgrammeGroupT[] = []
  if (useGroupedView || useTidy) {
    const byKey = new Map<string, ProgrammeGroupT & { _prices: { v: number; unit: string }[] }>()
    for (const group of sortedGroups) {
      const g = group as unknown as {
        id: string; name: string; day_of_week: string | null; time_slot: string | null
        location: string | null; max_capacity: number; class_type: string | null
        is_featured: boolean; price_per_session: number | null; age_group: string | null
        short_description: string | null; term_id: string | null
      }
      // A programme sold as many one-slot classes is usually named after its slot
      // ("1-2-1 - Friday - 3:45 Slot"). Take the day and time out of the name so
      // they group into one card with the times as chips; the chips carry them.
      const rawName = g.name.trim().replace(/\s+/g, ' ')
      const stripped = rawName
        .replace(/\b(mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)(day|nesday|sday|urday|rsday)?s?\b(?!\s+(night|morning|evening|club))/gi, ' ')
        .replace(/\b\d{1,2}[:.]\d{2}\s*(am|pm)?\b/gi, ' ')
        .replace(/\b\d{1,2}\s*(am|pm)\b/gi, ' ')
        .replace(/\bslots?\b/gi, ' ')
        .replace(/\s*[-–|·,]\s*(?=[-–|·,]|$)/g, ' ')
        .replace(/^[\s\-–|·,]+|[\s\-–|·,]+$/g, '')
        .replace(/\s+/g, ' ')
        .trim()
      const normName = stripped.length >= 3 ? stripped : rawName
      // Alphanumeric-only key so admin spelling variants group together
      // ("Small Group 9-11yrs" / "9-11 yrs" / "9-11" are one programme).
      // Different digits (ages, B4/B5) still keep programmes apart.
      const key = `${normName.toLowerCase().replace(/[^a-z0-9]/g, '')}|${g.term_id || ''}`
      const typeConfig = CLASS_TYPE_CONFIG[g.class_type || 'group'] || CLASS_TYPE_CONFIG.group
      const count = countByGroup.get(g.id) || 0
      const capacity = g.max_capacity ?? 20
      const spotsLeft = Math.max(0, capacity - count)
      // Classes are sold as MONTHLY memberships (that's what checkout charges),
      // so show the cheapest matching plan's monthly amount to match the price
      // the parent actually pays on the next page. Fall back to a per-session
      // price only for classes with no monthly plan (genuine drop-in/one-off).
      let price: { v: number; unit: string } | null = null
      const plan = findCheapestPlanFor(g.id, g.class_type)
      if (plan) {
        price = { v: Number(plan.amount), unit: '/mo' }
      } else if (g.price_per_session != null && Number(g.price_per_session) > 0) {
        price = { v: Number(g.price_per_session), unit: '/session' }
      }
      let entry = byKey.get(key)
      if (!entry) {
        const term = g.term_id ? termById.get(g.term_id) || null : null
        entry = {
          key,
          name: normName,
          typeLabel: typeConfig.label,
          typeColor: typeConfig.color,
          ageGroups: [],
          priceLabel: null,
          shortDesc: g.short_description,
          isFeatured: false,
          term: term ? { name: term.name, start_date: term.start_date, end_date: term.end_date, parent_message: term.parent_message } : null,
          slots: [],
          _prices: [],
        }
        byKey.set(key, entry)
      }
      if (g.age_group && !entry.ageGroups.includes(g.age_group)) entry.ageGroups.push(g.age_group)
      if (g.is_featured) entry.isFeatured = true
      if (!entry.shortDesc && g.short_description) entry.shortDesc = g.short_description
      if (price) entry._prices.push(price)
      entry.slots.push({
        id: g.id,
        day: g.day_of_week,
        time: g.time_slot,
        location: g.location,
        spotsLeft,
        capacity,
        isFull: spotsLeft <= 0,
      })
    }
    programmeGroups = [...byKey.values()].map((e) => {
      const { _prices, ...rest } = e
      let priceLabel: string | null = null
      if (_prices.length > 0) {
        const units = new Set(_prices.map((p) => p.unit))
        const vals = _prices.map((p) => p.v)
        const min = Math.min(...vals)
        const max = Math.max(...vals)
        if (units.size === 1) {
          const unit = _prices[0].unit
          priceLabel = min === max ? `£${min.toFixed(0)}${unit}` : `£${min.toFixed(0)}–£${max.toFixed(0)}${unit}`
        } else {
          priceLabel = `from £${min.toFixed(0)}`
        }
      }
      rest.slots.sort((a, b) => {
        const dA = DAY_ORDER.indexOf(a.day || ''); const dB = DAY_ORDER.indexOf(b.day || '')
        if (dA !== dB) return (dA === -1 ? 99 : dA) - (dB === -1 ? 99 : dB)
        return (a.time || '').localeCompare(b.time || '')
      })
      return { ...rest, priceLabel }
    }).sort((a, b) => {
      if (a.isFeatured !== b.isFeatured) return a.isFeatured ? -1 : 1
      return b.slots.length - a.slots.length
    })
  }

  // Convert hex to r,g,b for CSS variable
  const hexToRgb = (hex: string) => {
    const h = hex.replace('#', '')
    const num = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16)
    return `${(num >> 16) & 255}, ${(num >> 8) & 255}, ${num & 255}`
  }

  // ─── Premium booking view (allowlisted orgs only — see src/lib/premium-booking.ts) ───
  // Single gated early-return so every non-allowlisted academy renders the
  // page below byte-identically. Flat (non-grouped) path only: the premium
  // re-skin covers ≤12-class academies; a premium org that ever crossed the
  // grouped-view threshold would fall back to the grouped view unchanged.
  // All numbers are REUSED from the computations above — seat counts from the
  // 078 RPC (countByGroup), prices via the exact same precedence as the
  // standard flat card (price_per_session first, else findCheapestPlanFor
  // monthly amount), and CTAs link to the same class-detail hrefs.
  if (!useTidy && !useGroupedView && isPremiumBookingOrg(org.id as string)) {
    const premiumClasses: PremiumClassCard[] = sortedGroups.map((group) => {
      const count = countByGroup.get(group.id) || 0
      const capacity = (group as unknown as { max_capacity: number }).max_capacity ?? 20
      const spotsLeft = capacity - count
      const isFull = spotsLeft <= 0
      const price = group.price_per_session as number | null
      const matchedPlan = findCheapestPlanFor(group.id, (group.class_type as string) || 'group')
      let priceValue: string | null = null
      let priceUnit: string | null = null
      if (price != null && Number(price) > 0) {
        priceValue = `£${Number(price).toFixed(0)}`
        priceUnit = '/session'
      } else if (matchedPlan) {
        priceValue = `£${Number(matchedPlan.amount).toFixed(0)}`
        priceUnit = '/mo'
      }
      return {
        id: group.id,
        name: group.name,
        day: group.day_of_week,
        time: group.time_slot,
        location: group.location,
        ageGroup: group.age_group as string | null,
        shortDesc: group.short_description as string | null,
        count,
        capacity,
        spotsLeft,
        isFull,
        priceValue,
        priceUnit,
        href: `/book/${slug}/class/${group.id}`,
        imageUrl: (group as unknown as { image_url?: string | null }).image_url || null,
      }
    })
    const venues = [...new Set(premiumClasses.map((c) => c.location).filter((v): v is string => !!v))]
    return (
      <>
        <AcademyPixel pixelId={(org as { meta_pixel_id?: string | null }).meta_pixel_id} />
        <PremiumBookingView
          orgName={org.name as string}
          logoUrl={org.logo_url as string | null}
          heroUrl={(org as { hero_image_url?: string | null }).hero_image_url || null}
          primaryColor={primaryColor as string}
          classes={premiumClasses}
          venues={venues}
          trialHref={`/book/${slug}/trial/quick`}
          isOwnerPreview={isOwnerPreview}
        />
      </>
    )
  }

  return (
    <div
      className="min-h-screen bg-[#0a0a0a] text-white"
      style={{ '--brand-primary': primaryColor, '--brand-primary-rgb': hexToRgb(primaryColor), '--color-accent': primaryColor } as React.CSSProperties}
    >
      <AcademyPixel pixelId={(org as { meta_pixel_id?: string | null }).meta_pixel_id} />
      {isOwnerPreview && (
        <div className="bg-amber-500/15 border-b border-amber-500/30 px-4 py-3 text-center">
          <p className="text-sm text-amber-200">
            <strong>Preview mode</strong> — this page isn&apos;t public yet. Parents can&apos;t see it until you go live.{' '}
            <a href="/dashboard/billing" className="underline font-semibold hover:text-amber-100">Choose a plan to go live →</a>
          </p>
        </div>
      )}
      <BookingPageHero
        slug={slug}
        orgName={org.name as string}
        orgDescription={org.description as string | null}
        orgLogo={org.logo_url as string | null}
        orgHeroImage={org.hero_image_url as string | null}
        orgHeroImageMobile={(org as { hero_image_mobile_url?: string | null }).hero_image_mobile_url ?? null}
        orgHeroVideo={(org as { hero_video_url?: string | null }).hero_video_url ?? null}
        primaryColor={primaryColor as string}
        trialHref={trialHref}
        totalPlayers={Math.max(parentCount || 0, anonVisiblePlayers)}
        totalSessions={sessionCount || 0}
        totalClasses={(groups || []).length}
      />

      <div className={useTidy ? 'max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-8 sm:space-y-10' : 'max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-12 space-y-8 sm:space-y-16'}>
        {/* Stripe-not-connected notice — shown when the academy hasn't finished Stripe Connect yet */}
        {/* pilot/demo orgs skip the setup banner — it's a showcase, not a live shop */}
        {!org.stripe_account_id && !(org as { pilot?: boolean }).pilot && (
          <section>
            <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 sm:p-6 text-amber-100">
              <div className="flex items-start gap-3">
                <div className="text-2xl shrink-0" aria-hidden>⚙️</div>
                <div>
                  <h3 className="font-bold text-base sm:text-lg text-amber-200 mb-1">Payments coming soon</h3>
                  <p className="text-sm text-amber-100/80">
                    {org.name} is finishing setup. You can still browse classes and book a <strong>{trialWord.toLowerCase()}</strong> below — paid subscriptions will be available shortly.
                  </p>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Trial CTA — neutral copy, never implies free/no-payment. A plain card in the
            academy's own colour (was a green gradient + emoji + "NEW" badge; John, 5 Nov 2026). */}
        {!useTidy && (<>
        <section>
          <Link
            href={trialHref}
            className="group flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-6 rounded-2xl border border-[#262626] bg-[#141414] p-5 sm:p-6 transition-colors hover:border-[#3a3a3a]"
          >
            <div className="flex-1">
              <h3 className="text-base sm:text-lg font-bold tracking-tight text-white">Not sure yet? Try a session first.</h3>
              <p className="mt-1 text-sm text-gray-400">{trialSubtitle}</p>
            </div>
            <span
              className="shrink-0 self-start sm:self-auto rounded-xl px-5 py-2.5 text-sm font-semibold transition-opacity group-hover:opacity-90"
              style={{ backgroundColor: primaryColor, color: textOnBrand }}
            >
              Book a {trialWord.toLowerCase()}
            </span>
          </Link>
        </section>

        {/* How it works — three plain steps (was emoji cards with number circles). */}
        <section>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white mb-4 sm:mb-5">How it works</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 border-t border-[#262626]">
            {[
              { step: 1, title: `Book a ${trialWord.toLowerCase()}`, desc: 'Come along to one session. No commitment.' },
              { step: 2, title: 'Join a class', desc: 'Pick the day and time that suits you.' },
              { step: 3, title: 'Watch them progress', desc: 'Coach reports after sessions, all in one app.' },
            ].map((item, i) => (
              <div key={item.step} className={`py-4 sm:py-5 sm:pr-5 ${i > 0 ? 'border-t sm:border-t-0 sm:border-l border-[#262626] sm:pl-5' : ''}`}>
                <p className="text-xs font-semibold uppercase tracking-[0.08em] text-gray-500 mb-2">Step {item.step}</p>
                <h3 className="font-semibold text-[15px] text-white mb-1">{item.title}</h3>
                <p className="text-sm text-gray-400 leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </section>

        </>)}

        {/* "Our Plans" generic section removed — each class card now shows its
            own class-specific pricing. Showing org-wide generic plans here
            confused parents with prices that didn't match individual classes. */}

        <section>
          {programmeName ? (<>
          <h2 id="classes" data-testid="programme-only" className="scroll-mt-24 text-2xl sm:text-3xl font-bold text-center mb-2 text-white">{programmeName}</h2>
          <p className="text-center text-sm sm:text-base text-gray-400 mb-6 sm:mb-8">
            Pick a class to book your place.{' '}
            <a href={`/book/${slug}#classes`} className="underline hover:text-white">See all our classes</a>
          </p>
          </>) : useTidy ? (
            <h2 id="classes" className="scroll-mt-24 text-xl sm:text-2xl font-bold mb-5 text-white">Classes</h2>
          ) : (<>
          <h2 id="classes" className={`scroll-mt-24 font-bold mb-2 text-white ${useGroupedView ? 'text-2xl sm:text-[28px] tracking-tight' : 'text-2xl sm:text-3xl text-center'}`}>{useGroupedView ? 'Weekly classes' : 'Weekly Classes'}</h2>
          <p className={`text-sm sm:text-base text-gray-400 mb-6 sm:mb-8 ${useGroupedView ? '' : 'text-center'}`}>Our regular training schedule</p>
          </>)}
          {useTidy ? (
            <TidyClassList groups={programmeGroups} primaryColor={primaryColor} slug={slug} />
          ) : useGroupedView ? (
            <GroupedClassList groups={programmeGroups} primaryColor={primaryColor} slug={slug} />
          ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
            {sortedGroups.map((group) => {
              const count = countByGroup.get(group.id) || 0
              const capacity = (group as unknown as { max_capacity: number }).max_capacity ?? 20
              const spotsLeft = capacity - count
              const isFull = spotsLeft <= 0
              const coach = group.coach as unknown as { full_name: string } | null
              const classType = (group.class_type as string) || 'group'
              const typeConfig = CLASS_TYPE_CONFIG[classType] || CLASS_TYPE_CONFIG.group
              const isFeatured = group.is_featured as boolean
              const price = group.price_per_session as number | null
              const ageGroup = group.age_group as string | null
              const shortDesc = group.short_description as string | null
              const coverImage = group.image_url as string | null
              const matchedPlan = findCheapestPlanFor(group.id, classType)

              return (
                <div key={group.id} className={`relative rounded-2xl overflow-hidden border transition-all duration-300 hover:shadow-xl hover:-translate-y-1 bg-[#141414] ${isFeatured ? 'border-2' : 'border-[#1e1e1e] hover:border-[#2a2a2a]'}`} style={isFeatured ? { borderColor: `${primaryColor}60`, boxShadow: `0 0 20px ${primaryColor}15` } : undefined}>
                  <div className={`relative h-28 sm:h-36 bg-gradient-to-br ${typeConfig.gradient} flex items-end p-3 sm:p-4`}>
                    {coverImage && (
                      <>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={coverImage} alt={group.name} className="absolute inset-0 w-full h-full object-cover" />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
                      </>
                    )}
                    {!coverImage && <div className="absolute top-3 right-3 w-16 h-16 rounded-full bg-white/10 blur-xl" />}
                    {!coverImage && <div className="absolute top-2 right-4 text-2xl opacity-30" dangerouslySetInnerHTML={{ __html: typeConfig.icon }} />}
                    {isFeatured && (
                      <div className="absolute top-3 left-3 flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/20 backdrop-blur-md border border-white/30 text-white text-[10px] font-bold uppercase tracking-wider">
                        <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20"><path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" /></svg>
                        Featured
                      </div>
                    )}
                    <div className="relative z-10 flex items-center gap-2 flex-wrap">
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-white/20 backdrop-blur-md text-white border border-white/20">{typeConfig.label}</span>
                      {ageGroup && <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-white/20 backdrop-blur-md text-white border border-white/20">{ageGroup}</span>}
                    </div>
                  </div>
                  <div className="p-4 sm:p-5">
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <h3 className="font-bold text-base leading-tight text-white">{group.name}</h3>
                      {price != null && Number(price) > 0 ? (
                        <span className="shrink-0 text-lg font-extrabold whitespace-nowrap text-white">&pound;{Number(price).toFixed(0)}<span className="text-xs font-medium text-white/40">/session</span></span>
                      ) : matchedPlan ? (
                        (() => {
                          const monthly = Number(matchedPlan.amount)
                          const qEnabled = isQuarterlyEnabledForOrg((org as Record<string, unknown>).id as string, (org as Record<string, unknown>).quarterly_billing_enabled as boolean | null | undefined)
                          const qPercent = Math.max(0, Math.min(50, Number((org as Record<string, unknown>).quarterly_discount_percent ?? 10)))
                          const quarterly = monthly * 3 * (1 - qPercent / 100)
                          const saving = monthly * 3 * (qPercent / 100)
                          return (
                            <div className="shrink-0 text-right whitespace-nowrap">
                              <div className="flex items-baseline justify-end gap-1">
                                <span className="text-2xl sm:text-3xl font-extrabold text-white">&pound;{monthly.toFixed(0)}</span>
                                <span className="text-xs font-medium text-white/40">/mo</span>
                              </div>
                              {qEnabled && qPercent > 0 && (
                                <div className="mt-1.5 inline-flex items-center gap-1 px-2 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300">
                                  <span className="text-[10px] font-bold uppercase tracking-wider">Save &pound;{saving.toFixed(0)}</span>
                                  <span className="text-[10px] opacity-80">· &pound;{quarterly.toFixed(0)}/3mo</span>
                                </div>
                              )}
                            </div>
                          )
                        })()
                      ) : null}
                    </div>
                    {shortDesc && <p className="text-xs text-gray-400 mb-3 line-clamp-2">{shortDesc}</p>}
                    {/* Phase 1B — Term block (only when class has term_id) */}
                    {(() => {
                      const termId = (group as unknown as { term_id: string | null }).term_id
                      if (!termId) return null
                      const t = termById.get(termId)
                      if (!t) return null
                      return (
                        <div className="mb-3">
                          <TermInfo
                            name={t.name}
                            start_date={t.start_date}
                            end_date={t.end_date}
                            parent_message={t.parent_message}
                          />
                        </div>
                      )
                    })()}
                    <div className="space-y-1.5 text-xs sm:text-sm text-gray-400 mb-3 sm:mb-4">
                      <div className="flex items-center gap-2">
                        <svg className="w-3.5 h-3.5 text-gray-500 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><rect x="3" y="4" width="18" height="18" rx="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" /></svg>
                        <span className="font-semibold text-white">{group.day_of_week || 'TBA'}</span>
                        {group.time_slot && <span className="text-gray-500">{group.time_slot}</span>}
                      </div>
                      {group.location && (
                        <div className="flex items-center gap-2">
                          <svg className="w-3.5 h-3.5 text-gray-500 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M17.657 16.657L13.414 20.9a2 2 0 01-2.828 0l-4.243-4.243a8 8 0 1111.314 0z" /><path strokeLinecap="round" strokeLinejoin="round" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
                          <span>{group.location}</span>
                        </div>
                      )}
                      {coach?.full_name && (
                        <div className="flex items-center gap-2">
                          <svg className="w-3.5 h-3.5 text-gray-500 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" /></svg>
                          <span>Coach {coach.full_name}</span>
                        </div>
                      )}
                    </div>
                    <div className="mb-3 sm:mb-4">
                      <div className="flex items-center justify-between mb-1.5">
                        {isFull ? (
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-red-400 bg-red-500/10 px-2 py-0.5 rounded-full">Class Full</span>
                        ) : spotsLeft <= 3 ? (
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-orange-400 bg-orange-500/10 px-2 py-0.5 rounded-full animate-pulse">Only {spotsLeft} spot{spotsLeft !== 1 ? 's' : ''} left!</span>
                        ) : (
                          <span className="text-xs text-gray-500">{spotsLeft} spots available</span>
                        )}
                        <span className="text-xs text-gray-500">{count}/{capacity}</span>
                      </div>
                      <div className="w-full bg-[#1e1e1e] rounded-full h-1.5">
                        <div className="h-1.5 rounded-full transition-all" style={{ width: `${Math.min(100, (count / capacity) * 100)}%`, backgroundColor: isFull ? '#ef4444' : spotsLeft <= 3 ? '#f97316' : primaryColor }} />
                      </div>
                    </div>
                    <Link
                      href={`/book/${slug}/class/${group.id}`}
                      className="block w-full text-center py-3.5 sm:py-4 rounded-xl font-extrabold text-base transition-all hover:scale-[1.03] active:scale-[0.97] hover:brightness-110"
                      style={
                        isFull
                          ? { backgroundColor: '#1e1e1e', color: '#9ca3af' }
                          : {
                              background: `linear-gradient(135deg, #ffffff 0%, #e8f9fc 100%)`,
                              color: '#0a0a0a',
                              boxShadow: `0 8px 28px ${primaryColor}50, 0 0 0 2px ${primaryColor}, inset 0 -3px 0 rgba(0,0,0,0.06)`,
                            }
                      }
                    >
                      {isFull ? 'Join Waitlist' : 'Book Now'} &rarr;
                    </Link>
                  </div>
                </div>
              )
            })}
          </div>
          )}
        </section>

        {(events || []).length > 0 && (
          <section>
            <h2 className="text-2xl sm:text-3xl font-bold text-center mb-2 text-white">Upcoming Events</h2>
            <p className="text-center text-sm sm:text-base text-gray-400 mb-6 sm:mb-8">Holiday camps, tournaments & more</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {(events || []).map((event) => (
                <div key={event.id} className="rounded-xl border border-[#1e1e1e] bg-[#141414] p-5 hover:border-[#2a2a2a] transition-all">
                  <div className="flex items-start justify-between mb-2">
                    <div>
                      <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-purple-500/10 text-purple-400 capitalize">{((event.event_type as string) || 'event').replace('_', ' ')}</span>
                      <h3 className="font-bold mt-2 text-white">{event.name}</h3>
                    </div>
                    {Number(event.price) > 0 && <span className="text-lg font-bold text-white">&pound;{Number(event.price).toFixed(0)}</span>}
                  </div>
                  {event.description && <p className="text-sm text-gray-400 mb-2">{event.description}</p>}
                  <div className="space-y-1 text-sm text-gray-400">
                    <div><span className="inline-block mr-1.5">&#128197;</span>{new Date(event.start_date).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}{event.start_date !== event.end_date && (<> — {new Date(event.end_date).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}</>)}</div>
                    {event.start_time && <div><span className="inline-block mr-1.5">&#128336;</span>{event.start_time}{event.end_time && ` — ${event.end_time}`}</div>}
                    {event.location && <div><span className="inline-block mr-1.5">&#128205;</span>{event.location}</div>}
                  </div>
                  <Link href={`/auth/signup?org=${slug}`} className="mt-4 block w-full text-center py-2 rounded-lg font-medium transition-opacity hover:opacity-90" style={{ backgroundColor: primaryColor, color: textOnBrand }}>Book Now</Link>
                </div>
              ))}
            </div>
          </section>
        )}

        {hasCamps && (
          <section className="relative overflow-hidden rounded-2xl p-4 sm:p-8 text-center text-white" style={{ background: `linear-gradient(135deg, #065f46 0%, ${primaryColor} 100%)` }}>
            <div className="relative z-10">
              {/* Was &#127945; — U+1F3C9, a RUGBY ball, on the camps section of
                  every football academy's booking page. Now the shared stroked
                  icon set, same as the rest of the app. */}
              <span className="mx-auto mb-2 flex h-9 w-9 sm:h-11 sm:w-11 items-center justify-center rounded-xl bg-white/15" aria-hidden>
                <svg className="h-5 w-5 sm:h-6 sm:w-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                  {PALETTE_ICON_PATHS['tent']}
                </svg>
              </span>
              <h2 className="text-2xl sm:text-3xl font-bold mb-2">Football Camps</h2>
              <p className="text-sm sm:text-base text-white/70 mb-4 sm:mb-5 max-w-md mx-auto">Holiday camps with full-day sessions, games, tournaments &amp; more.</p>
              <Link href={`/book/${slug}/camps`} className="inline-block px-6 sm:px-8 py-2.5 sm:py-3 rounded-full font-semibold text-sm sm:text-base transition-transform hover:scale-105" style={{ backgroundColor: 'white', color: '#0a0a0a' }}>View Camps &rarr;</Link>
            </div>
          </section>
        )}

        {useTidy && (
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-4 sm:px-5" style={{ borderColor: `${primaryColor}55`, backgroundColor: `${primaryColor}0f` }} data-testid="tidy-trial">
            <p className="text-[15px] text-white">
              Not sure yet?
              <span className="block text-[13.5px] text-gray-400">{offersFreeTrial ? 'Try a session first. No account needed.' : trialSubtitle}</span>
            </p>
            <Link href={trialHref} className="rounded-[10px] border px-4 py-2 text-[13.5px] font-bold" style={{ borderColor: primaryColor, color: primaryColor }}>Book a {trialWord.toLowerCase()}</Link>
          </section>
        )}

        {!useTidy && (<>
        <section className="relative overflow-hidden rounded-2xl p-4 sm:p-8 text-center text-white" style={{ background: `linear-gradient(135deg, #0a0a0a 0%, ${primaryColor} 100%)` }}>
          <div className="relative z-10">
            <span className="text-2xl sm:text-3xl block mb-2">&#9917;</span>
            <h2 className="text-2xl sm:text-3xl font-bold mb-2">Not sure yet? Book a trial session.</h2>
            <p className="text-sm sm:text-base text-white/70 mb-4 sm:mb-5 max-w-md mx-auto">See if it&apos;s the right fit for your child — no commitment needed.</p>
            <Link href={trialHref} className="inline-block px-6 sm:px-8 py-2.5 sm:py-3 rounded-full font-semibold text-sm sm:text-base transition-transform hover:scale-105" style={{ backgroundColor: 'white', color: '#0a0a0a' }}>Book a {trialWord} &rarr;</Link>
          </div>
        </section>

        {/* Trust Signals */}
        {((parentCount ?? 0) > 5 || (sessionCount ?? 0) > 20) && (
          <section className="rounded-2xl border border-[#1e1e1e] bg-[#141414] p-4 sm:p-10">
            <h2 className="text-xl sm:text-2xl font-bold text-center mb-6 sm:mb-8 text-white">Why families choose {org.name}</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 sm:gap-6 text-center">
              {(parentCount ?? 0) > 0 && (
                <div>
                  <div className="text-3xl sm:text-4xl font-extrabold mb-1 text-white">{parentCount}+</div>
                  <div className="text-sm text-white/50">Active Players</div>
                </div>
              )}
              {(sessionCount ?? 0) > 0 && (
                <div>
                  <div className="text-3xl sm:text-4xl font-extrabold mb-1 text-white">{sessionCount?.toLocaleString()}+</div>
                  <div className="text-sm text-white/50">Sessions Delivered</div>
                </div>
              )}
              {(groups || []).length > 0 && (
                <div className="col-span-2 sm:col-span-1">
                  <div className="text-3xl sm:text-4xl font-extrabold mb-1 text-white">{(groups || []).length}</div>
                  <div className="text-sm text-white/50">Weekly Classes</div>
                </div>
              )}
            </div>
          </section>
        )}

        {/* Trust / Qualification Badges */}
        <section>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
            {[
              { label: 'FA Qualified Coaches', icon: '&#127942;' },
              { label: 'DBS Checked', icon: '&#128274;' },
              { label: 'First Aid Trained', icon: '&#10010;' },
              { label: 'Fun & Safe Environment', icon: '&#128155;' },
            ].map((badge) => (
              <div key={badge.label} className="flex flex-col items-center gap-2 rounded-2xl border border-[#1e1e1e] bg-[#141414] p-4 sm:p-5 text-center">
                <div className="flex h-10 w-10 sm:h-11 sm:w-11 items-center justify-center rounded-full text-base sm:text-lg" style={{ backgroundColor: `${primaryColor}20`, color: primaryColor }} dangerouslySetInnerHTML={{ __html: badge.icon }} />
                <span className="text-[11px] sm:text-xs font-semibold text-gray-300">{badge.label}</span>
              </div>
            ))}
          </div>
        </section>

        </>)}

        {/* FAQ Accordion — the academy's own questions if they've set any
            (Settings → Branding), hidden if they've cleared them, otherwise
            the standard five. */}
        {faqs.length > 0 && (
        <section>
          {useTidy ? (
            <h2 className="text-xl sm:text-2xl font-bold mb-4 text-white">Good to know</h2>
          ) : (<>
          <h2 className="text-2xl sm:text-3xl font-bold text-center mb-2 text-white">Frequently Asked Questions</h2>
          <p className="text-center text-sm sm:text-base text-gray-400 mb-6 sm:mb-8">Everything you need to know</p>
          </>)}
          <div className={useTidy ? 'space-y-2.5' : 'space-y-3 max-w-2xl mx-auto'}>
            {faqs.map((faq) => (
              <details key={faq.q} className="group rounded-2xl border border-[#1e1e1e] bg-[#141414] overflow-hidden">
                <summary className="flex cursor-pointer items-center justify-between px-4 sm:px-5 py-3.5 sm:py-4 text-sm font-semibold text-white select-none list-none [&::-webkit-details-marker]:hidden">
                  <span>{faq.q}</span>
                  <span className="ml-4 shrink-0 text-gray-500 transition-transform group-open:rotate-45 text-lg leading-none">+</span>
                </summary>
                <div className="px-4 sm:px-5 pb-4 text-sm text-gray-400 leading-relaxed">{faq.a}</div>
              </details>
            ))}
          </div>
        </section>
        )}

        <section className="text-center py-6 sm:py-12 px-4 rounded-2xl border border-[#1e1e1e]" style={{ backgroundColor: `${primaryColor}08` }}>
          {useTidy ? (<>
          <h2 className="text-xl sm:text-2xl font-bold mb-2 text-white">Got a question?</h2>
          <p className="text-sm sm:text-base text-gray-400 mb-5">Ask {org.name} before you book.</p>
          <div className="flex flex-wrap gap-3 justify-center items-center">
            <EnquiryButton orgId={org.id} academyName={org.name} primaryColor={primaryColor} />
          </div>
          </>) : (<>
          <h2 className="text-2xl sm:text-3xl font-bold mb-2 text-white">Ready to get started?</h2>
          <p className="text-sm sm:text-base text-gray-400 mb-5 sm:mb-6">Sign up today and book your child&apos;s first class</p>
          <div className="flex flex-wrap gap-3 justify-center items-center">
            <Link href={`/auth/signup?org=${slug}`} className="px-6 sm:px-8 py-2.5 sm:py-3 rounded-full font-semibold text-sm sm:text-base transition-transform hover:scale-105" style={{ backgroundColor: primaryColor, color: textOnBrand }}>Sign Up Free</Link>
            <Link href={trialHref} className="px-6 sm:px-8 py-2.5 sm:py-3 rounded-full font-semibold text-sm sm:text-base border-2 transition-transform hover:scale-105" style={{ borderColor: primaryColor, color: primaryColor }}>Book a {trialWord}</Link>
            <EnquiryButton orgId={org.id} academyName={org.name} primaryColor={primaryColor} />
          </div>
          </>)}
          {(org.contact_email || org.contact_phone) && (
            <div className="mt-6 flex flex-wrap gap-4 justify-center text-sm text-gray-500">
              {org.contact_email && <span>&#9993;&#65039; {org.contact_email}</span>}
              {org.contact_phone && <span>&#128222; {org.contact_phone}</span>}
            </div>
          )}
          {(org.social_facebook || org.social_instagram) && (
            <div className="mt-3 flex gap-4 justify-center text-sm">
              {org.social_facebook && <a href={org.social_facebook} target="_blank" rel="noopener noreferrer" className="text-gray-500 hover:text-gray-300 transition-colors">Facebook</a>}
              {org.social_instagram && <a href={org.social_instagram} target="_blank" rel="noopener noreferrer" className="text-gray-500 hover:text-gray-300 transition-colors">Instagram</a>}
            </div>
          )}
        </section>
      </div>

      <footer className="border-t border-[#1e1e1e] py-6 text-center text-xs text-gray-600">Powered by Player Portal</footer>
    </div>
  )
}

/** Standard FAQs shown when an academy hasn't written their own. */
const DEFAULT_BOOKING_FAQS: { q: string; a: string }[] = [
  { q: 'What should my child wear?', a: 'Comfortable sportswear, shin pads, and appropriate footwear for the surface (astroturf trainers or football boots). Please bring a water bottle too.' },
  { q: 'What happens if it rains?', a: 'Sessions run in all weather unless conditions are unsafe. If a session is cancelled due to extreme weather, we will notify you in advance and offer a make-up session.' },
  { q: 'Can I change sessions?', a: 'Yes! You can switch between available sessions at any time by contacting us or through your parent portal. Subject to availability.' },
  { q: 'What age groups do you cater for?', a: 'We offer classes for children of all ages, from toddlers through to teens. Check our weekly schedule above to find the right group for your child.' },
  { q: 'Is there a trial session available?', a: 'Yes — most classes offer a trial session so your child can experience our coaching before committing. The trial price (if any) is shown on the class page when you book. Tap "Book a Trial" to get started.' },
]

/** NULL → standard five; [] → none; array → the academy's own (blank rows dropped). */
function resolveBookingFaqs(raw: unknown): { q: string; a: string }[] {
  if (!Array.isArray(raw)) return DEFAULT_BOOKING_FAQS
  return raw
    .filter((f): f is { q: string; a: string } => !!f && typeof f === 'object' && typeof (f as { q?: unknown }).q === 'string' && typeof (f as { a?: unknown }).a === 'string')
    .map((f) => ({ q: f.q.trim(), a: f.a.trim() }))
    .filter((f) => f.q && f.a)
}

/** True for a light hex colour (white, pale cyan), so text on it should be dark. */
function isLightColour(hex: string): boolean {
  const h = hex.replace('#', '')
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h
  const n = parseInt(full.slice(0, 6), 16)
  if (Number.isNaN(n)) return false
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.6
}
