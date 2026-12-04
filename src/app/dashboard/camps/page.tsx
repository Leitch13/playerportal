import { CAMP_WAITLIST_SOURCE, waitingByCamp } from '@/lib/camp-waitlist'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { requireFeature } from '@/lib/features'
import EmptyState from '@/components/EmptyState'
import CampForm from './CampForm'
import CampActions from './CampActions'
// Camps Safe Edit — Phase 1A. Flag gates the Edit entry point; OFF ⇒ page
// renders identically to the create-only original (no extra reads, no Edit item).
import { CAMP_EDIT_ENABLED, CAMP_STRUCTURAL_EDIT_ENABLED } from '@/lib/camps-edit'
// Flexible Camps — Phase 1. Flag gates the booking-mode picker inside
// CampForm. OFF ⇒ CampForm renders and saves identically to the whole-camp
// original (no mode toggle, no flex fields, no camp_days rows written).
//
// Global Rollout hotfix — the publish-permission decision reads
// FLEXIBLE_CAMPS_ALLOW_ALL / the allowlist from process.env, which only
// exist server-side. This page (a server component) evaluates it once
// and passes `flexiblePublishAllowed` down; the client components never
// read the env vars themselves.
import {
  BOOKING_MODE_FLEXIBLE_DAYS,
  FLEXIBLE_CAMPS_ENABLED,
  isFlexibleModePublishBlocked,
} from '@/lib/flexible-camps'

type Camp = {
  id: string
  organisation_id: string
  name: string
  description: string | null
  start_date: string
  end_date: string
  daily_start_time: string | null
  daily_end_time: string | null
  location: string | null
  age_group: string | null
  price: number | null
  max_capacity: number | null
  image_url: string | null
  what_to_bring: string | null
  schedule: unknown
  is_published: boolean
  created_at: string
  early_bird_price: number | null
  early_bird_deadline: string | null
  sibling_discount_enabled: boolean
  sibling_discount_percent: number | null
  collect_medical_info: boolean
  require_consent: boolean
  training_group_id: string | null
  // Flexible Camps (Phase 0/1). Nullable so existing rows without the
  // column (there shouldn't be any post-migration 095) still parse.
  booking_mode: string | null
  // Flexible Camps (Phase 3E). Per-day price surfaces on the camps list
  // when the camp is flexible. Nullable for whole-camp rows.
  flex_price_per_day: number | null
  // Early drop-off / stay later times (migration 130). Optional: read only to label the chips.
  early_dropoff_time?: string | null
  late_pickup_time?: string | null
}

type CampBooking = {
  camp_id: string
  amount_paid: number | null
  payment_status: string
  // Migration 130 + long-standing medical_info. Optional: the fallback read below leaves them out.
  early_dropoff?: boolean | null
  late_pickup?: boolean | null
  extras_amount?: number | string | null
  medical_info?: string | null
}

function getCampStatus(camp: Camp, bookingCount: number): string {
  const today = new Date().toISOString().split('T')[0]
  if (camp.end_date < today) return 'past'
  if (!camp.is_published) return 'draft'
  if (camp.max_capacity && bookingCount >= camp.max_capacity) return 'full'
  if (camp.start_date <= today && camp.end_date >= today) return 'ongoing'
  return 'upcoming'
}

// The coloured date block on each card: "DECEMBER", "21–23", "Mon to Wed · 3 days".
function dateBlock(start: string, end: string, days: number) {
  const s = new Date(start + 'T00:00:00')
  const e = new Date(end + 'T00:00:00')
  const sameMonth = s.getMonth() === e.getMonth() && s.getFullYear() === e.getFullYear()
  const month = sameMonth
    ? s.toLocaleDateString('en-GB', { month: 'long', year: s.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' })
    : `${s.toLocaleDateString('en-GB', { month: 'short' })} to ${e.toLocaleDateString('en-GB', { month: 'short', year: e.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' })}`
  const dates = start === end ? `${s.getDate()}` : `${s.getDate()}–${e.getDate()}`
  const dayNames = start === end
    ? s.toLocaleDateString('en-GB', { weekday: 'long' })
    : `${s.toLocaleDateString('en-GB', { weekday: 'short' })} to ${e.toLocaleDateString('en-GB', { weekday: 'short' })}`
  return { month, dates, line: `${dayNames} · ${days} ${days === 1 ? 'day' : 'days'}` }
}

// "09:00" -> "9am", "15:30" -> "3:30pm"
function niceTime(t: string | null | undefined): string {
  if (!t) return ''
  const [hs, ms] = t.slice(0, 5).split(':')
  const h = Number(hs)
  if (Number.isNaN(h)) return t
  const suffix = h >= 12 ? 'pm' : 'am'
  const h12 = h % 12 === 0 ? 12 : h % 12
  return `${h12}${ms && ms !== '00' ? `:${ms}` : ''}${suffix}`
}

export default async function CampsPage() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/auth/signin')
  await requireFeature('camps')

  const { data: profile } = await supabase
    .from('profiles')
    .select('role, organisation_id')
    .eq('id', user.id)
    .single()

  if (!profile || !['admin', 'coach'].includes(profile.role)) {
    redirect('/dashboard')
  }

  const orgId = profile.organisation_id || ''

  // Get org slug for share links
  const { data: org } = await supabase
    .from('organisations')
    .select('slug')
    .eq('id', orgId)
    .single()

  const orgSlug = org?.slug || ''

  const { data: camps } = await supabase
    .from('camps')
    .select('*')
    .eq('organisation_id', orgId)
    .order('start_date', { ascending: false })

  const allCamps = (camps || []) as Camp[]

  // Get all bookings for these camps
  const campIds = allCamps.map((c) => c.id)
  let allBookings: CampBooking[] = []
  if (campIds.length > 0) {
    // Same one read as before, plus the extras columns (migration 130) and medical notes for the
    // card chips. If the extras columns are missing, read exactly what the page always read.
    const first = await supabase
      .from('camp_bookings')
      .select('camp_id, amount_paid, payment_status, early_dropoff, late_pickup, extras_amount, medical_info')
      .in('camp_id', campIds)
    if (first.error && (first.error as { code?: string }).code === '42703') {
      const { data: bookings } = await supabase
        .from('camp_bookings')
        .select('camp_id, amount_paid, payment_status')
        .in('camp_id', campIds)
      allBookings = (bookings || []) as CampBooking[]
    } else {
      allBookings = (first.data || []) as CampBooking[]
    }
  }

  // How many people are on each camp's waiting list (read-only; see src/lib/camp-waitlist.ts).
  const { data: waitRows } = await supabase
    .from('leads')
    .select('notes')
    .eq('organisation_id', orgId)
    .eq('source', CAMP_WAITLIST_SOURCE)
    .not('status', 'in', '(enrolled,lost)')
    .limit(1000)
  const waitingCounts = waitingByCamp((waitRows || []) as Array<{ notes: string | null }>)

  // Build booking stats per camp
  type Stats = { bookingCount: number; paidCount: number; revenue: number; unpaidCount: number; anyRows: number; unpaidAmount: number; earlyCount: number; lateCount: number; extrasTaken: number; medicalCount: number }
  const campStats: Record<string, Stats> = {}
  for (const camp of allCamps) {
    const campBookings = allBookings.filter((b) => b.camp_id === camp.id)
    const paidBookings = campBookings.filter((b) => b.payment_status === 'paid')
    // Bookings holding a place (paid or booked-not-paid).
    const placeBookings = campBookings.filter((b) => ['pending', 'paid'].includes(b.payment_status))
    campStats[camp.id] = {
      // A pending booking stores what is owed in amount_paid (see src/lib/camp-payment-display.ts).
      unpaidAmount: campBookings.filter((b) => b.payment_status === 'pending').reduce((sum, b) => sum + Number(b.amount_paid || 0), 0),
      earlyCount: placeBookings.filter((b) => b.early_dropoff).length,
      lateCount: placeBookings.filter((b) => b.late_pickup).length,
      extrasTaken: paidBookings.reduce((sum, b) => sum + Number(b.extras_amount || 0), 0),
      medicalCount: placeBookings.filter((b) => { const m = (b.medical_info || '').trim(); return m !== '' && !/^(none|no|n\/?a|nil|nothing|-)\.?$/i.test(m) }).length,
      bookingCount: campBookings.filter((b) => ['pending', 'paid'].includes(b.payment_status)).length,
      // Booking rows of ANY status (cancelled and refunded included): zero means nothing
      // has ever been booked, so the edit form unlocks price and dates.
      anyRows: campBookings.length,
      paidCount: paidBookings.length,
      revenue: paidBookings.reduce((sum, b) => sum + Number(b.amount_paid || 0), 0),
      // Booked but not paid yet: these hold a place.
      unpaidCount: campBookings.filter((b) => b.payment_status === 'pending').length,
    }
  }

  // Total revenue across all camps
  const totalRevenue = Object.values(campStats).reduce((sum, s) => sum + s.revenue, 0)
  
  // Get training groups for the form
  const { data: groups } = await supabase
    .from('training_groups')
    .select('id, name')
    .eq('organisation_id', orgId)
    .order('name')

  const trainingGroups = (groups || []) as { id: string; name: string }[]

  // Global Rollout hotfix — evaluate the flexible-publish permission HERE,
  // server-side, where FLEXIBLE_CAMPS_ALLOW_ALL and the allowlist actually
  // exist. "Would a flexible-days camp belonging to this org be allowed to
  // publish?" All camps on this page belong to orgId, so one boolean covers
  // every row. Client components receive it as a prop and never consult
  // process.env themselves.
  const flexiblePublishAllowed = !isFlexibleModePublishBlocked(
    BOOKING_MODE_FLEXIBLE_DAYS,
    orgId,
  )

  // ── Oct 2026 — the calm, card layout. Same data and the same actions; only
  // how it is laid out changed. Camps are grouped by where they are in their
  // life: on sale or coming up, drafts, and past (folded away). ──
  const withStatus = allCamps.map((camp) => {
    const stats: Stats = campStats[camp.id] || { bookingCount: 0, paidCount: 0, revenue: 0, unpaidCount: 0, anyRows: 0, unpaidAmount: 0, earlyCount: 0, lateCount: 0, extrasTaken: 0, medicalCount: 0 }
    return { camp, stats, status: getCampStatus(camp, stats.bookingCount) }
  })
  const live = withStatus.filter((c) => ['ongoing', 'upcoming', 'full'].includes(c.status)).sort((a, b) => a.camp.start_date.localeCompare(b.camp.start_date))
  const drafts = withStatus.filter((c) => c.status === 'draft').sort((a, b) => a.camp.start_date.localeCompare(b.camp.start_date))
  const past = withStatus.filter((c) => c.status === 'past')
  const liveBooked = live.reduce((n, c) => n + c.stats.bookingCount, 0)
  const liveUnpaid = live.reduce((n, c) => n + c.stats.unpaidCount, 0)

  // Nov 2026 premium look: same data and actions as the Oct card layout, drawn as wide cards.
  const STATUS: Record<string, { label: string; cls: string; dot: string; cover: string }> = {
    ongoing: { label: 'Running now', cls: 'bg-[#67c79a]/[0.12] text-[#7fd4ab]', dot: 'bg-[#67c79a]', cover: 'bg-[#0e5f72]' },
    upcoming: { label: 'On sale', cls: 'bg-[#67c79a]/[0.12] text-[#7fd4ab]', dot: 'bg-[#67c79a]', cover: 'bg-[#0e5f72]' },
    full: { label: 'Full', cls: 'bg-[#4ecde6]/[0.12] text-[#4ecde6]', dot: 'bg-[#4ecde6]', cover: 'bg-[#1c3d6b]' },
    draft: { label: 'Draft, not on sale', cls: 'bg-[#d8a95a]/[0.12] text-[#e2bc7a]', dot: 'bg-[#d8a95a]', cover: 'bg-[#3a3324]' },
    past: { label: 'Finished', cls: 'bg-white/[0.06] text-[#a9b6ca]', dot: 'bg-[#8c9ab0]', cover: 'bg-[#142236]' },
  }
  const dayCount = (c: Camp) => Math.round((new Date(c.end_date + 'T00:00:00').getTime() - new Date(c.start_date + 'T00:00:00').getTime()) / 86_400_000) + 1
  const money = (n: number) => `£${n.toLocaleString('en-GB', { maximumFractionDigits: 0 })}`

  // ── Summary strip: four numbers, all from the one camp_bookings read above. ──
  const totalUnpaidAmount = withStatus.reduce((n, c) => n + c.stats.unpaidAmount, 0)
  const totalUnpaidCount = withStatus.reduce((n, c) => n + c.stats.unpaidCount, 0)
  const totalExtras = withStatus.reduce((n, c) => n + c.stats.extrasTaken, 0)
  const totalEarly = withStatus.reduce((n, c) => n + c.stats.earlyCount, 0)
  const totalLate = withStatus.reduce((n, c) => n + c.stats.lateCount, 0)
  const liveAllCapped = live.length > 0 && live.every((c) => !!c.camp.max_capacity)
  const liveCapacity = live.reduce((n, c) => n + (c.camp.max_capacity || 0), 0)
  const livePct = liveAllCapped && liveCapacity > 0 ? Math.min(100, Math.round((liveBooked / liveCapacity) * 100)) : null
  const statCard = 'flex flex-col gap-2.5 rounded-[18px] border border-white/[0.06] bg-[#0f1a2b] px-5 py-[18px] shadow-[0_18px_40px_rgba(0,0,0,0.32)]'
  const statNum = 'font-display text-[28px] font-extrabold leading-none tracking-[-0.02em] tabular-nums sm:text-[32px]'

  const iconCls = 'h-4 w-4 shrink-0 text-[#8c9ab0]'
  const chipBase = 'rounded-lg border px-2.5 py-1 text-xs font-semibold'

  const campCard = ({ camp, stats, status }: (typeof withStatus)[number]) => {
    const pct = camp.max_capacity ? Math.min(100, Math.round((stats.bookingCount / camp.max_capacity) * 100)) : null
    const days = dayCount(camp)
    const when = dateBlock(camp.start_date, camp.end_date, days)
    const priceText = camp.booking_mode === 'flexible_days'
      ? (camp.flex_price_per_day != null ? `${money(Number(camp.flex_price_per_day))} a day` : 'Price not set')
      : (camp.price != null ? money(Number(camp.price)) : 'Price not set')
    const st = STATUS[status] || STATUS.past
    const isFull = !!camp.max_capacity && stats.bookingCount >= camp.max_capacity
    const nearlyFull = pct != null && pct >= 85 && !isFull
    const placesLeft = camp.max_capacity ? Math.max(0, camp.max_capacity - stats.bookingCount) : null
    const waiting = waitingCounts.get(camp.id) || 0
    return (
      <article
        key={camp.id}
        className={`grid grid-cols-1 overflow-hidden rounded-[20px] border border-white/[0.06] bg-[#0f1a2b] shadow-[0_18px_40px_rgba(0,0,0,0.32)] lg:grid-cols-[200px_minmax(0,1fr)_280px] xl:grid-cols-[220px_minmax(0,1fr)_300px] ${status === 'past' ? 'opacity-80' : ''}`}
        data-testid="camp-card"
      >
        {/* Date block: the camp photo shows through when there is one. */}
        <div className={`relative flex flex-row flex-wrap items-baseline gap-x-3 gap-y-1 px-5 py-4 lg:flex-col lg:items-start lg:justify-center lg:gap-1.5 lg:px-6 lg:py-6 ${st.cover}`}>
          {camp.image_url && (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={camp.image_url} alt="" className="absolute inset-0 h-full w-full object-cover opacity-35" />
              <div className="absolute inset-0 bg-gradient-to-br from-black/10 to-black/50" />
            </>
          )}
          <span className="relative order-2 text-xs font-bold uppercase tracking-[0.12em] text-white/75 lg:order-1">{when.month}</span>
          <span className="relative order-1 font-display text-[34px] font-extrabold leading-none tracking-[-0.02em] tabular-nums text-white lg:order-2 lg:text-[44px]">{when.dates}</span>
          <span className="relative order-3 text-[13px] font-medium text-white/80">{when.line}</span>
        </div>

        {/* Middle: status, name, where/when/price, chips. */}
        <div className="flex min-w-0 flex-col gap-3 px-5 py-5 lg:gap-3.5 lg:px-6 lg:py-[22px]">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className={`inline-flex items-center gap-[7px] rounded-full px-2.5 py-1 text-xs font-semibold ${st.cls}`}>
              <span className={`h-[7px] w-[7px] rounded-full ${st.dot}`} aria-hidden />
              {st.label}
            </span>
            {camp.age_group && <span className="text-[12.5px] text-[#8c9ab0]">{camp.age_group}</span>}
          </div>
          <Link href={`/dashboard/camps/${camp.id}`} className="block truncate font-display text-[19px] font-extrabold tracking-[-0.01em] text-white transition-colors hover:text-[#4ecde6] sm:text-[21px]">
            {camp.name}
          </Link>
          <div className="flex flex-wrap gap-x-[18px] gap-y-1.5 text-[13px] text-[#a9b6ca]">
            {camp.location && (
              <span className="flex min-w-0 items-center gap-1.5">
                <svg className={iconCls} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8} aria-hidden><path strokeLinecap="round" strokeLinejoin="round" d="M12 21s-7-6.2-7-11.5a7 7 0 0114 0C19 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></svg>
                <span className="truncate">{camp.location}</span>
              </span>
            )}
            {camp.daily_start_time && camp.daily_end_time && (
              <span className="flex items-center gap-1.5 tabular-nums">
                <svg className={iconCls} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8} aria-hidden><circle cx="12" cy="12" r="9" /><path strokeLinecap="round" strokeLinejoin="round" d="M12 7v5l3 2" /></svg>
                {niceTime(camp.daily_start_time)} to {niceTime(camp.daily_end_time)}
              </span>
            )}
            <span className="flex items-center gap-1.5 tabular-nums">
              <svg className={iconCls} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8} aria-hidden><path strokeLinecap="round" strokeLinejoin="round" d="M3 12V4h8l10 10-8 8L3 12z" /><circle cx="7.5" cy="8.5" r="1.5" /></svg>
              {priceText}{camp.booking_mode === 'flexible_days' ? ' · parents pick their days' : ''}
            </span>
          </div>
          {(stats.earlyCount > 0 || stats.lateCount > 0 || stats.unpaidCount > 0 || stats.medicalCount > 0 || waiting > 0) && (
            <div className="flex flex-wrap gap-2">
              {stats.earlyCount > 0 && (
                <span className={`${chipBase} border-[#d8a95a]/30 bg-[#d8a95a]/[0.12] text-[#e2bc7a]`}>
                  Early{camp.early_dropoff_time ? ` ${niceTime(camp.early_dropoff_time)}` : ' drop-off'} &middot; {stats.earlyCount}
                </span>
              )}
              {stats.lateCount > 0 && (
                <span className={`${chipBase} border-[#a78bfa]/30 bg-[#a78bfa]/[0.12] text-[#c4b5fd]`}>
                  Late{camp.late_pickup_time ? ` ${niceTime(camp.late_pickup_time)}` : ' pick-up'} &middot; {stats.lateCount}
                </span>
              )}
              {stats.unpaidCount > 0 && (
                <Link href={`/dashboard/camps/${camp.id}`} className={`${chipBase} border-[#e0736d]/35 bg-[#e0736d]/[0.14] text-[#f3a29d] transition-colors hover:bg-[#e0736d]/25`}>
                  {stats.unpaidAmount > 0 ? `${money(stats.unpaidAmount)} to collect · ` : ''}{stats.unpaidCount} not paid yet
                </Link>
              )}
              {stats.medicalCount > 0 && (
                <span className={`${chipBase} border-white/[0.06] bg-[#142236] text-[#c4cfdf]`}>
                  {stats.medicalCount} medical {stats.medicalCount === 1 ? 'note' : 'notes'}
                </span>
              )}
              {waiting > 0 && (
                <span className={`${chipBase} border-[#d8a95a]/30 bg-[#d8a95a]/[0.08] text-[#d8a95a]`} data-testid="camp-waiting-count">{waiting} waiting</span>
              )}
            </div>
          )}
        </div>

        {/* Right: places, money taken, actions. */}
        <div className="flex flex-col gap-3.5 border-t border-white/[0.05] bg-white/[0.015] px-5 py-5 lg:border-l lg:border-t-0 lg:px-6 lg:py-[22px]">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-[13px] text-[#a9b6ca]">Places</span>
            <span className="font-display text-[22px] font-extrabold tabular-nums text-white">
              {stats.bookingCount}
              {camp.max_capacity ? <span className="text-sm font-bold text-[#8c9ab0]"> / {camp.max_capacity}</span> : <span className="text-sm font-bold text-[#8c9ab0]"> booked</span>}
            </span>
          </div>
          {pct != null && (
            <div className="h-2 overflow-hidden rounded-full bg-[#1b2b44]" aria-hidden>
              <div className={`h-full rounded-full ${pct >= 85 ? 'bg-[#d8a95a]' : 'bg-[#4ecde6]'}`} style={{ width: `${pct}%` }} />
            </div>
          )}
          <div className="flex items-baseline justify-between gap-3 text-[13px]">
            <span className={`font-semibold ${isFull || nearlyFull ? 'text-[#e2bc7a]' : 'text-[#a9b6ca]'}`}>
              {status === 'past'
                ? 'Camp finished'
                : placesLeft == null
                ? 'No limit on places'
                : isFull
                  ? 'Full'
                  : nearlyFull
                    ? `Nearly full · ${placesLeft} left`
                    : `${placesLeft} ${placesLeft === 1 ? 'place' : 'places'} left`}
            </span>
            <span className="font-display font-bold tabular-nums text-[#7fd4ab]">{money(stats.revenue)} taken</span>
          </div>
          <div className="mt-auto flex items-center gap-2 pt-1">
            <Link href={`/dashboard/camps/${camp.id}`} className="flex h-[38px] flex-1 items-center justify-center rounded-[10px] bg-[#4ecde6] px-3 text-[13.5px] font-semibold text-[#04141a] transition-colors hover:bg-[#8fe3f2]">
              See who&rsquo;s booked
            </Link>
            <CampActions
              campId={camp.id}
              campName={camp.name}
              isPublished={camp.is_published}
              orgSlug={orgSlug}
              editEnabled={CAMP_EDIT_ENABLED}
              camp={CAMP_EDIT_ENABLED ? {
                id: camp.id,
                name: camp.name,
                description: camp.description,
                start_date: camp.start_date,
                end_date: camp.end_date,
                daily_start_time: camp.daily_start_time,
                daily_end_time: camp.daily_end_time,
                location: camp.location,
                age_group: camp.age_group,
                price: camp.price,
                max_capacity: camp.max_capacity,
                image_url: camp.image_url,
                what_to_bring: camp.what_to_bring,
                is_published: camp.is_published,
                early_bird_price: camp.early_bird_price,
                sibling_discount_enabled: camp.sibling_discount_enabled,
                sibling_discount_percent: camp.sibling_discount_percent,
                training_group_id: camp.training_group_id,
                schedule: Array.isArray(camp.schedule)
                  ? (camp.schedule as { day: string; date: string; activities: string[] }[])
                  : [],
                // Flexible Camps (Phase 1) — plumb the mode
                // through so CampEditForm can lock publishing
                // for flexible drafts.
                booking_mode: camp.booking_mode,
                flex_price_per_day: camp.flex_price_per_day,
                // Flexible Camps (Phase 3E pilot gate) — org
                // id is consulted against the allowlist
                // inside the CampEditForm.
                organisation_id: camp.organisation_id,
              } : undefined}
              bookedCount={CAMP_EDIT_ENABLED ? stats.bookingCount : undefined}
              unbooked={stats.anyRows === 0}
              trainingGroups={CAMP_EDIT_ENABLED ? trainingGroups : undefined}
              structuralEnabled={CAMP_EDIT_ENABLED && CAMP_STRUCTURAL_EDIT_ENABLED}
              // Flexible Camps (Phase 1) — CampActions uses this
              // to lock the row-action publish button. Passed
              // unconditionally so pre-existing flexible drafts
              // stay guarded even if the create flag is off.
              bookingMode={camp.booking_mode}
              // Flexible Camps (Phase 3E pilot gate) — org
              // id is consulted against the allowlist
              // inside the row-action publish handler.
              organisationId={camp.organisation_id}
              // Global Rollout hotfix — server-evaluated
              // publish permission (see above). Client code
              // cannot read the env vars this derives from.
              flexiblePublishAllowed={flexiblePublishAllowed}
            />
          </div>
        </div>
      </article>
    )
  }

  const sectionHeading = 'text-xs font-semibold uppercase tracking-[0.07em] text-[#8c9ab0]'
  const jumpPill = 'inline-flex h-8 items-center rounded-lg px-3.5 text-[13px] text-[#c4cfdf] transition-colors hover:bg-[#4ecde6] hover:text-[#04141a]'

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-[28px] font-extrabold tracking-[-0.02em] text-white sm:text-[32px]">Camps</h1>
          <p className="mt-1 text-sm text-[#a9b6ca] tabular-nums" data-testid="camps-headline">
            {allCamps.length === 0
              ? 'Holiday camps and one-off days.'
              : `${live.length} on sale or coming up · ${liveBooked} booked${liveUnpaid > 0 ? ` · ${liveUnpaid} not paid yet` : ''} · ${money(totalRevenue)} taken across all camps`}
          </p>
        </div>
        <CampForm
          orgId={orgId}
          orgSlug={orgSlug}
          trainingGroups={trainingGroups}
          existingCamps={allCamps as unknown as Parameters<typeof CampForm>[0]['existingCamps']}
          flexibleCampsEnabled={FLEXIBLE_CAMPS_ENABLED}
          flexiblePublishAllowed={flexiblePublishAllowed}
        />
      </div>

      {allCamps.length === 0 ? (
        <EmptyState message="No camps yet. Press Create camp to set up your first one." />
      ) : (
        <>
          <section aria-label="Your camps at a glance" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4" data-testid="camps-summary">
            <div className={statCard}>
              <p className="text-[13px] font-medium text-[#a9b6ca]">Taken for camps</p>
              <p className={`${statNum} text-white`}>{money(totalRevenue)}</p>
              <p className="text-[12.5px] text-[#8c9ab0]">paid, across all camps</p>
            </div>
            <div className={statCard}>
              <p className="text-[13px] font-medium text-[#a9b6ca]">Places booked</p>
              <p className={`${statNum} text-white`}>
                {liveBooked}
                {liveAllCapped && <span className="text-lg font-bold text-[#8c9ab0]"> / {liveCapacity}</span>}
              </p>
              {livePct != null ? (
                <div className="h-1.5 overflow-hidden rounded-full bg-[#1b2b44]" aria-hidden>
                  <div className="h-full rounded-full bg-[#4ecde6]" style={{ width: `${livePct}%` }} />
                </div>
              ) : (
                <p className="text-[12.5px] text-[#8c9ab0]">{live.length > 0 ? 'on camps on sale and coming up' : 'No camps on sale right now'}</p>
              )}
            </div>
            <div className={statCard}>
              <p className="text-[13px] font-medium text-[#a9b6ca]">Still to collect</p>
              <p className={`${statNum} ${totalUnpaidAmount > 0 ? 'text-[#f3a29d]' : 'text-white'}`}>{money(totalUnpaidAmount)}</p>
              <p className={`text-[12.5px] ${totalUnpaidCount > 0 ? 'font-semibold text-[#f3a29d]' : 'text-[#8c9ab0]'}`}>
                {totalUnpaidCount > 0
                  ? `${totalUnpaidCount} ${totalUnpaidCount === 1 ? 'booking' : 'bookings'} not paid yet · send pay links from the camp`
                  : 'Every booking is paid'}
              </p>
            </div>
            <div className={statCard}>
              <p className="text-[13px] font-medium text-[#a9b6ca]">Early drop-off and stay later</p>
              {totalExtras > 0 || totalEarly > 0 || totalLate > 0 ? (
                <>
                  <p className={`${statNum} text-[#e2bc7a]`}>{money(totalExtras)}</p>
                  <p className="text-[12.5px] text-[#8c9ab0]">{totalEarly} early · {totalLate} late, on top of places</p>
                </>
              ) : (
                <>
                  <p className={`${statNum} text-[#8c9ab0]`}>None yet</p>
                  <p className="text-[12.5px] text-[#8c9ab0]">Switch them on in a camp&rsquo;s details</p>
                </>
              )}
            </div>
          </section>

          {/* Jump to a group. Every group stays on the page, exactly as before. */}
          <nav aria-label="Camp groups" className="flex w-fit max-w-full flex-wrap items-center gap-1 rounded-[11px] border border-white/[0.07] bg-[#0f1a2b] p-1">
            <a href="#camps-on-sale" className={`${jumpPill} bg-[#4ecde6] font-semibold text-[#04141a]`}>On sale ({live.length})</a>
            {drafts.length > 0 && <a href="#camps-drafts" className={jumpPill}>Drafts ({drafts.length})</a>}
            {past.length > 0 && <a href="#camps-past" className={jumpPill}>Finished ({past.length})</a>}
          </nav>

          {live.length > 0 ? (
            <section id="camps-on-sale" className="scroll-mt-6 space-y-3">
              <h2 className={sectionHeading}>On sale and coming up · {live.length}</h2>
              <div className="flex flex-col gap-4">{live.map(campCard)}</div>
            </section>
          ) : (
            <p id="camps-on-sale" className="rounded-[18px] border border-white/[0.06] bg-[#0f1a2b] px-6 py-6 text-sm text-[#a9b6ca]">No camps on sale right now.</p>
          )}

          {drafts.length > 0 && (
            <section id="camps-drafts" className="scroll-mt-6 space-y-3">
              <h2 className={sectionHeading}>Drafts · {drafts.length}</h2>
              <div className="flex flex-col gap-4">{drafts.map(campCard)}</div>
            </section>
          )}

          {past.length > 0 && (
            <details id="camps-past" className="group scroll-mt-6 rounded-[18px] border border-white/[0.06] bg-[#0f1a2b] px-5 py-4 sm:px-6" data-testid="camps-past">
              <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
                <span className="flex flex-col gap-1">
                  <span className="text-[15px] font-semibold text-white">Finished camps · {past.length}</span>
                  <span className="text-[13px] text-[#8c9ab0] tabular-nums">
                    {past.reduce((n, c) => n + c.stats.bookingCount, 0)} booked · {money(past.reduce((n, c) => n + c.stats.revenue, 0))} taken
                  </span>
                </span>
                <span className="text-[13.5px] font-semibold text-[#4ecde6]"><span className="group-open:hidden">Show</span><span className="hidden group-open:inline">Hide</span></span>
              </summary>
              <div className="mt-4 flex flex-col gap-4">{past.map(campCard)}</div>
            </details>
          )}
        </>
      )}
    </div>
  )
}
