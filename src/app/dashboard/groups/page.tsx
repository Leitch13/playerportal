import ClassFilters from './ClassFilters'
import { classFilterOptions, matchesClassFilters } from '@/lib/class-filters'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import EmptyState from '@/components/EmptyState'
import GroupForm from './GroupForm'
import { CLASS_ROW_GRID } from './class-row-grid'
import GroupCard from './GroupCard'
import { pricesForClass } from '@/lib/class-prices'
// Classes Revenue Intelligence Phase 1A — read-only Revenue & Capacity strip.
// Flag-gated; OFF ⇒ no extra reads, byte-identical page.
import {
  CLASSES_REVOPS_ENABLED,
  monthlyAmount,
  buildClassIntel,
  type ClassIntel,
  type ClassesRollup,
} from '@/lib/classes-revops'
import type { ClassesView } from '@/components/classes/ClassesRevenueStrip'
import { classCoachNames } from '@/lib/class-coaches'

// Mirrors the Waitlist page's column-duality handling (task #248/#249).
const WAITLIST_SCHEMA_FIX_ON = process.env.WAITLIST_SCHEMA_FIX_ENABLED === 'true'

export default async function GroupsPage({
  searchParams,
}: {
  searchParams?: Promise<{ q?: string; view?: string; day?: string; age?: string; venue?: string; coach?: string; show?: string }>
}) {
  const sp = await searchParams
  const q = (sp?.q || '').trim().toLowerCase()
  // ?view= comes from clicking a tile in the Revenue & Capacity strip: it
  // narrows the grid to open / at-risk / waitlisted / full / needs-attention.
  const VIEWS: ClassesView[] = ['open', 'risk', 'waitlist', 'full', 'attention']
  const view: ClassesView | null = VIEWS.includes(sp?.view as ClassesView) ? (sp!.view as ClassesView) : null
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/auth/signin')

  const { data: profile } = await supabase
    .from('profiles')
    .select('organisation_id, role')
    .eq('id', user.id)
    .single()

  const orgId = profile?.organisation_id || ''
  const role = profile?.role || 'parent'
  const isAdmin = role === 'admin'

  // Get org slug for shareable class links
  const { data: org } = await supabase
    .from('organisations')
    .select('slug')
    .eq('id', orgId)
    .single()
  const orgSlug = org?.slug || ''

  const { data: groups } = await supabase
    .from('training_groups')
    .select('*, coach:profiles!training_groups_coach_id_fkey(full_name)')
    .eq('organisation_id', orgId)
    .order('name')

  // Classes parents can't pay for: no price fits them (src/lib/class-prices.ts). Admins only.
  const { data: pricePlans } = isAdmin
    ? await supabase.from('subscription_plans').select('id, name, amount, interval, training_group_id, class_type, active').eq('organisation_id', orgId)
    : { data: [] }
  // Lowest on-sale price a parent sees for each class (same cascade as the booking page), for the Price column.
  const planPriceById = new Map<string, { amount: number; interval: string | null; many: boolean }>()
  for (const g of groups || []) {
    if (!isAdmin) break
    const { prices } = pricesForClass((pricePlans || []) as { id: string; name: string; amount: number; interval: string | null; training_group_id: string | null; class_type: string | null; active: boolean | null }[], { id: g.id as string, class_type: (g as { class_type?: string | null }).class_type ?? null })
    if (!prices.length) continue
    const low = prices.reduce((a, b) => (Number(b.amount) < Number(a.amount) ? b : a))
    planPriceById.set(g.id as string, { amount: Number(low.amount), interval: (low as { interval?: string | null }).interval ?? null, many: prices.length > 1 })
  }
  const noPriceIds = new Set((groups || []).filter((g) => isAdmin && pricesForClass((pricePlans || []) as { id: string; name: string; amount: number; training_group_id: string | null; class_type: string | null; active: boolean | null }[], { id: g.id as string, class_type: (g as { class_type?: string | null }).class_type ?? null }).prices.length === 0).map((g) => g.id as string))

  const { data: coaches } = await supabase
    .from('profiles')
    .select('id, full_name')
    .eq('organisation_id', orgId)
    .in('role', ['admin', 'coach'])
    .order('full_name')

  // Phase 1B — load active+upcoming terms so the class form can offer them
  // in its Term dropdown. Read-only; absent term column is fine (defaults []).
  const { data: termsForDropdown } = await supabase
    .from('terms')
    .select('id, name, start_date, end_date')
    .eq('organisation_id', orgId)
    .order('start_date', { ascending: true })

  // Get enrolment counts per group
  const groupIds = (groups || []).map((g) => g.id)
  const { data: enrolments } = groupIds.length > 0
    ? await supabase
        .from('enrolments')
        .select('group_id')
        .in('group_id', groupIds)
        .eq('status', 'active')
    : { data: [] as { group_id: string }[] }

  const countByGroup = new Map<string, number>()
  for (const e of enrolments || []) {
    countByGroup.set(e.group_id, (countByGroup.get(e.group_id) || 0) + 1)
  }

  // ── Classes Revenue Intelligence Phase 1A — read-only Revenue & Capacity strip.
  // Built only when the flag is ON, from three flag-gated reads (canonical seat
  // counts via get_group_seat_counts, org subscription plans, waitlist counts).
  // Flag OFF ⇒ none of this runs, no extra queries, byte-identical page. ──
  let classRollup: ClassesRollup | null = null
  let classNeedsAttention: ClassIntel[] = []
  const classIntelById = new Map<string, ClassIntel>()
  if (CLASSES_REVOPS_ENABLED && (groups || []).length > 0) {
    // Canonical occupancy (active+pending), read-only RPC.
    const { data: seatRows } = await supabase.rpc('get_group_seat_counts', { p_org_id: orgId })
    const seatByGroup = new Map<string, number>()
    for (const r of (seatRows || []) as Array<{ group_id: string; seat_count: number | string }>) {
      seatByGroup.set(r.group_id, Number(r.seat_count) || 0)
    }
    // Per-class monthly price: match subscription_plans by class_type, prefer the
    // 'month' plan, interval-normalised. Read-only.
    const { data: plans } = await supabase
      .from('subscription_plans')
      .select('class_type, amount, interval')
      .eq('organisation_id', orgId)
    const monthlyByClassType = new Map<string, number>()
    for (const p of (plans || []) as Array<{ class_type: string | null; amount: number | string | null; interval: string | null }>) {
      if (!p.class_type) continue
      const m = monthlyAmount(p)
      if (m <= 0) continue
      const existing = monthlyByClassType.get(p.class_type)
      // 'month' interval is the headline price; otherwise keep the first seen.
      if (existing == null || (p.interval || '').toLowerCase() === 'month') monthlyByClassType.set(p.class_type, m)
    }
    // Waitlist demand per class (waiting + offered), read-only.
    const wlCol = WAITLIST_SCHEMA_FIX_ON ? 'group_id' : 'training_group_id'
    const { data: wl } = await supabase
      .from('waitlist')
      .select(`${wlCol}, status`)
      .eq('organisation_id', orgId)
      .in('status', ['waiting', 'offered'])
    const waitingByGroup = new Map<string, number>()
    for (const w of (wl || []) as Array<Record<string, unknown>>) {
      const gid = w[wlCol] as string | null
      if (gid) waitingByGroup.set(gid, (waitingByGroup.get(gid) || 0) + 1)
    }
    const intel = buildClassIntel(
      (groups || []) as Array<{ id: string; name: string; day_of_week?: string | null; time_slot?: string | null; max_capacity?: number | null; class_type?: string | null }>,
      seatByGroup,
      waitingByGroup,
      monthlyByClassType,
    )
    classRollup = intel.rollup
    classNeedsAttention = intel.needsAttention
    for (const c of intel.classes) classIntelById.set(c.id, c)
  }

  // ?q= filters by name / venue / coach / age group — server-side so it
  // works without JS and survives refresh/share.
  const visibleGroups = q
    ? (groups || []).filter((g) => {
        const coach = (g.coach as unknown as { full_name?: string } | null)?.full_name || ''
        const hay = `${g.name || ''} ${g.location || ''} ${coach} ${(g as unknown as { age_group?: string | null }).age_group || ''}`.toLowerCase()
        return hay.includes(q)
      })
    : (groups || [])

  // ?view= (from the Revenue & Capacity tiles) narrows further. Only when the
  // strip is on — otherwise there is no intel to filter by and the param is
  // ignored, so the page never renders empty by accident.
  const matchesView = (id: string): boolean => {
    if (!view || classIntelById.size === 0) return true
    const c = classIntelById.get(id)
    if (!c) return false
    switch (view) {
      case 'open': return c.capacity > 0 && c.openSeats > 0
      case 'risk': return c.status === 'at_risk'
      case 'waitlist': return c.waiting > 0 || c.capacity === 0
      case 'full': return c.status === 'full' || c.openSeats === 0
      case 'attention': return c.status !== 'healthy'
    }
  }
  // ?day= ?age= ?venue= ?coach= — the filter row. Options come from the academy's own
  // classes, so nothing is offered that would show an empty list. See src/lib/class-filters.ts.
  const filterable = (g: (typeof visibleGroups)[number]) => ({
    day_of_week: g.day_of_week as string | null,
    age_group: (g as unknown as { age_group?: string | null }).age_group ?? null,
    location: g.location as string | null,
    coachName: (g.coach as unknown as { full_name?: string } | null)?.full_name || null,
  })
  const classFilters = { day: (sp?.day || '').trim(), age: (sp?.age || '').trim(), venue: (sp?.venue || '').trim(), coach: (sp?.coach || '').trim() }
  const filterOptions = classFilterOptions((groups || []).map(filterable))
  // ?show= live (default) | hidden | all. Unpublished classes are the academy's archive: they
  // can't always be deleted (history is kept), so they sit under 'Hidden' instead of cluttering the list.
  const isLive = (g: { is_published?: boolean | null }) => g.is_published !== false
  const hiddenCount = (groups || []).filter((g) => !isLive(g as { is_published?: boolean | null })).length
  const show: 'live' | 'hidden' | 'all' = sp?.show === 'hidden' || sp?.show === 'all' ? sp.show : 'live'
  const matchesShow = (g: { is_published?: boolean | null }) => show === 'all' || (show === 'hidden' ? !isLive(g) : isLive(g))
  const showHref = (s: 'live' | 'hidden' | 'all') => {
    const u = new URLSearchParams()
    for (const [k, v] of Object.entries(sp || {})) if (k !== 'show' && typeof v === 'string' && v) u.set(k, v)
    if (s !== 'live') u.set('show', s)
    const qs = u.toString()
    return qs ? `/dashboard/groups?${qs}` : '/dashboard/groups'
  }
  const viewGroups = visibleGroups.filter((g) => matchesShow(g as { is_published?: boolean | null }) && matchesView(g.id) && matchesClassFilters(filterable(g), classFilters))
  const VIEW_LABEL: Record<ClassesView, string> = {
    open: 'classes with places free', risk: 'quiet classes', waitlist: 'classes with a waiting list',
    full: 'full classes', attention: 'classes needing attention',
  }

  // Sort by day of week
  const DAY_ORDER = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
  const sortedGroups = [...viewGroups].sort((a, b) => {
    const dayA = DAY_ORDER.indexOf(a.day_of_week || '')
    const dayB = DAY_ORDER.indexOf(b.day_of_week || '')
    return (dayA === -1 ? 99 : dayA) - (dayB === -1 ? 99 : dayB) || String(a.time_slot || '').localeCompare(String(b.time_slot || ''))
  })

  // Stats
  const totalClasses = (groups || []).length
  const totalEnrolled = Array.from(countByGroup.values()).reduce((a, b) => a + b, 0)
  const totalCapacity = (groups || []).reduce((sum, g) => sum + ((g.max_capacity as number) ?? 20), 0)
  const fillRate = totalCapacity > 0 ? Math.round((totalEnrolled / totalCapacity) * 100) : 0
  const placesToFill = (groups || []).reduce((sum, g) => sum + Math.max(0, ((g.max_capacity as number) ?? 20) - (countByGroup.get(g.id) || 0)), 0)
  const needsSetup = (groups || []).filter((g) => !g.coach_id || !g.time_slot || !g.day_of_week || !g.location || noPriceIds.has(g.id as string)).length
  const venueCount = new Set((groups || []).map((g) => (g.location as string | null)?.trim()).filter(Boolean)).size
  const statCard = 'flex flex-col gap-2.5 rounded-[18px] border border-white/[0.06] bg-[#0f1a2b] px-5 py-[18px] shadow-[0_18px_40px_rgba(0,0,0,0.32)]'

  return (
    <div className="bg-[#080e18] -m-6 lg:-m-8 p-6 lg:p-8 min-h-screen text-white">
    <div className="space-y-6">
      {/* Header — counts live here as one quiet line, not a band of stat tiles */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[28px] font-extrabold tracking-[-0.02em] text-white sm:text-[32px]">Classes</h1>
          <p className="mt-1 text-sm text-[#a9b6ca]">
            {totalClasses} class{totalClasses === 1 ? '' : 'es'}{venueCount > 0 ? ` across ${venueCount} ${venueCount === 1 ? 'venue' : 'venues'}` : ''}
            {view && classIntelById.size > 0 && (
              <>
                {' '}· showing <span className="font-semibold text-white/80">{sortedGroups.length}</span> {VIEW_LABEL[view]}
                {' '}<Link href="/dashboard/groups" className="font-semibold text-[#4ecde6] hover:underline">Clear</Link>
              </>
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
        <form method="GET" className="relative">
          <svg className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/50" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <circle cx="11" cy="11" r="7" /><path strokeLinecap="round" d="M21 21l-4.3-4.3" />
          </svg>
          <input
            type="search"
            name="q"
            defaultValue={q}
            placeholder="Search classes, venues, coaches…"
            className="h-11 w-64 rounded-[11px] border border-white/[0.08] bg-[#0f1a2b] pl-9 pr-3 text-sm text-white placeholder:text-white/50 outline-none transition-colors focus:border-[#4ecde6]/50 sm:w-72"
          />
        </form>
        <Link href="/dashboard/calendar" className="inline-flex h-11 items-center rounded-[11px] border border-white/[0.12] px-4 text-sm font-medium text-white transition-colors hover:border-[#4ecde6]">Timetable</Link>
        </div>
      </div>

      {/* Nov 2026 — the premium look: four numbers that matter, then the week as one list. */}
      {totalClasses > 0 && (
        <section aria-label="Your classes at a glance" className="grid grid-cols-2 gap-4 xl:grid-cols-4" data-testid="classes-summary">
          <div className={statCard}>
            <p className="text-[13px] font-medium text-[#a9b6ca]">Players in classes</p>
            <p className="font-display text-[30px] font-extrabold leading-none tracking-[-0.02em] tabular-nums">{totalEnrolled}</p>
            <p className="text-[12.5px] text-[#8c9ab0]">across {totalClasses} {totalClasses === 1 ? 'class' : 'classes'}</p>
          </div>
          <div className={statCard}>
            <p className="text-[13px] font-medium text-[#a9b6ca]">How full you are</p>
            <p className="font-display text-[30px] font-extrabold leading-none tracking-[-0.02em] tabular-nums">{fillRate}%</p>
            <div className="h-1.5 rounded-full bg-[#1b2b44]"><div className="h-1.5 rounded-full bg-[#4ecde6]" style={{ width: `${Math.min(100, fillRate)}%` }} /></div>
          </div>
          <Link href={CLASSES_REVOPS_ENABLED ? '/dashboard/groups?view=open' : '/dashboard/groups'} className={`${statCard} transition-colors hover:border-[#4ecde6]/30`}>
            <p className="text-[13px] font-medium text-[#a9b6ca]">Places to fill</p>
            <p className="font-display text-[30px] font-extrabold leading-none tracking-[-0.02em] tabular-nums text-[#7fd4ab]">{placesToFill}</p>
            <p className="text-[12.5px] text-[#8c9ab0]">of {totalCapacity} places</p>
          </Link>
          <div className={statCard}>
            <p className="text-[13px] font-medium text-[#a9b6ca]">Finish setting up</p>
            <p className={`font-display text-[30px] font-extrabold leading-none tracking-[-0.02em] tabular-nums ${needsSetup > 0 ? 'text-[#e2bc7a]' : 'text-white'}`}>{needsSetup}</p>
            <p className="text-[12.5px] text-[#8c9ab0]">{needsSetup > 0 ? `${needsSetup === 1 ? 'class needs' : 'classes need'} a coach, time, venue or price` : 'Every class is ready'}</p>
          </div>
        </section>
      )}

      {/* Oct 2026 — the calm page. The big "Revenue & capacity" band (classes at
          risk, below viable) is gone from the top. The same four filters are
          still here as one quiet row, and only the ones with something in them. */}
      {CLASSES_REVOPS_ENABLED && classRollup && (
        <div className="flex flex-wrap items-center gap-2" data-testid="classes-quick-filters">
          {([
            ['open', classRollup.totalOpenSeats, `${classRollup.totalOpenSeats} ${classRollup.totalOpenSeats === 1 ? 'place' : 'places'} free`],
            ['waitlist', classRollup.totalWaitlisted, `${classRollup.totalWaitlisted} on a waiting list`],
            ['risk', classRollup.atRiskCount, `${classRollup.atRiskCount} quiet ${classRollup.atRiskCount === 1 ? 'class' : 'classes'}`],
          ] as Array<[ClassesView, number, string]>).filter(([, n]) => n > 0).map(([key, , label]) => (
            <Link
              key={key}
              href={view === key ? '/dashboard/groups' : `/dashboard/groups?view=${key}`}
              className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                view === key ? 'border-[#4ecde6] bg-[#4ecde6] text-[#04141a]' : 'border-[#293b58] text-[#93a2ba] hover:text-white'
              }`}
            >
              {label}
            </Link>
          ))}
          <Link
            href={view === 'full' ? '/dashboard/groups' : '/dashboard/groups?view=full'}
            className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
              view === 'full' ? 'border-[#4ecde6] bg-[#4ecde6] text-[#04141a]' : 'border-[#293b58] text-[#93a2ba] hover:text-white'
            }`}
          >
            Full classes
          </Link>
        </div>
      )}

      {hiddenCount > 0 && (
        <div className="flex flex-wrap items-center gap-2" data-testid="classes-show-filter" role="group" aria-label="Show live or hidden classes">
          {([
            ['live', `Live (${totalClasses - hiddenCount})`],
            ['hidden', `Hidden (${hiddenCount})`],
            ['all', 'All'],
          ] as Array<['live' | 'hidden' | 'all', string]>).map(([key, label]) => (
            <Link
              key={key}
              href={showHref(key)}
              aria-current={show === key ? 'page' : undefined}
              className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                show === key ? 'border-[#4ecde6] bg-[#4ecde6] text-[#04141a]' : 'border-[#293b58] text-[#93a2ba] hover:text-white'
              }`}
            >
              {label}
            </Link>
          ))}
        </div>
      )}

      <ClassFilters {...filterOptions} current={classFilters} shown={viewGroups.length} total={(groups || []).length} />

      {/* Create new class (admin only) */}
      {isAdmin && <GroupForm coaches={coaches || []} orgId={orgId} terms={termsForDropdown || []} />}

      {/* Classes by day */}
      {(groups || []).length === 0 ? (
        <div className="rounded-[18px] border border-white/[0.06] bg-[#0f1a2b] shadow-[0_18px_40px_rgba(0,0,0,0.32)] p-12 text-center">
          <svg className="mx-auto mb-4 h-10 w-10 text-white/20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
            <rect x="3" y="5" width="18" height="16" rx="3" /><path d="M8 3v4M16 3v4M3 10h18" strokeLinecap="round" />
          </svg>
          <h3 className="mb-1 text-lg font-bold text-white">No classes yet</h3>
          <p className="text-sm text-white/50">Create your first class to start enrolling players</p>
        </div>
      ) : sortedGroups.length === 0 ? (
        <div className="rounded-[18px] border border-white/[0.06] bg-[#0f1a2b] shadow-[0_18px_40px_rgba(0,0,0,0.32)] p-10 text-center">
          {q ? (
            <p className="text-sm text-white/60">Nothing matches <span className="font-semibold text-white">&ldquo;{q}&rdquo;</span></p>
          ) : (
            <p className="text-sm text-white/60" data-testid="classes-none-match">{classFilters.day || classFilters.age || classFilters.venue || classFilters.coach ? 'No classes match those filters.' : `No ${view ? VIEW_LABEL[view] : 'classes'} right now.`}</p>
          )}
          <a href="/dashboard/groups" className="mt-2 inline-block text-xs font-semibold text-[#4ecde6] hover:underline">{q ? 'Clear search' : 'Show all classes'}</a>
        </div>
      ) : (
        <section aria-label="This week's classes" className="rounded-[18px] border border-white/[0.06] bg-[#0f1a2b] px-4 pb-2 pt-1 shadow-[0_18px_40px_rgba(0,0,0,0.32)] sm:px-6">
          <div className={`hidden gap-x-5 py-3 text-xs font-semibold uppercase tracking-[0.07em] text-[#7d8ba3] lg:grid ${CLASS_ROW_GRID}`}>
            <span>When</span><span>Class</span><span>Coach</span><span>Price</span><span>Places</span><span className="sr-only">Actions</span>
          </div>
          {sortedGroups.map((g) => {
                  const enrolled = countByGroup.get(g.id) || 0
                  const capacity = (g.max_capacity as number) ?? 20
                  const coach = g.coach as unknown as { full_name: string } | null

                  return (
                    <GroupCard
                      key={g.id}
                      group={{
                        id: g.id,
                        name: g.name,
                        day_of_week: g.day_of_week,
                        time_slot: g.time_slot,
                        location: g.location,
                        coach_id: g.coach_id,
                        extra_coach_ids: (g as unknown as { extra_coach_ids?: string[] | null }).extra_coach_ids ?? [],
                        max_capacity: capacity,
                        age_group: (g as unknown as { age_group: string | null }).age_group,
                        description: (g as unknown as { description: string | null }).description,
                        price_per_session: (g as unknown as { price_per_session: number | null }).price_per_session,
                        // Without this the editor opened with the trial price blank and every
                        // save wrote it back as null — a priced trial silently went free.
                        trial_price: (g as unknown as { trial_price: number | null }).trial_price ?? null,
                        end_time: null,
                        class_type: (g as unknown as { class_type: string | null }).class_type,
                        short_description: (g as unknown as { short_description: string | null }).short_description,
                        long_description: (g as unknown as { long_description: string | null }).long_description,
                        benefits: (g as unknown as { benefits: string[] | null }).benefits,
                        suitable_for: (g as unknown as { suitable_for: string | null }).suitable_for,
                        what_to_bring: (g as unknown as { what_to_bring: string | null }).what_to_bring,
                        image_url: (g as unknown as { image_url: string | null }).image_url,
                        is_featured: (g as unknown as { is_featured: boolean | null }).is_featured,
                        // Phase 1B — passed through so GroupForm's edit mode preselects the term.
                        term_id: (g as unknown as { term_id: string | null }).term_id ?? null,
                        // Migration 103 — publish state (absent/true => visible).
                        is_published: (g as unknown as { is_published: boolean | null }).is_published ?? true,
                      }}
                      coachName={classCoachNames(coach?.full_name || null, (g as unknown as { extra_coach_ids?: string[] | null }).extra_coach_ids, coaches || [])}
                      enrolled={enrolled}
                      isAdmin={isAdmin}
                      noPrice={noPriceIds.has(g.id as string)}
                      planPrice={planPriceById.get(g.id as string) ?? null}
                      coaches={coaches || []}
                      orgId={orgId}
                      orgSlug={orgSlug}
                      terms={termsForDropdown || []}
                      variant="row"
                    />
                  )
                })}
        </section>
      )}
    </div>
    </div>
  )
}
