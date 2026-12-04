/**
 * Sprint 9 — Camp detail / roster page.
 *
 * Admin-only page that lists every player booked onto one specific camp,
 * with summary stats (booked / capacity / revenue) and the manual
 * "Add player" entry point.
 *
 * Read-only on the server side: every mutation goes through the
 * client component + the /api/admin/camps/[campId]/add-player route.
 *
 * No subscription / capacity-RPC / trial / Stripe-fee logic is touched.
 * Read-only SELECTs on camps, camp_bookings, players, profiles.
 */
import { missingDetails } from '@/lib/camp-missing-details'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { requireFeature } from '@/lib/features'
import AddPlayerToCamp, { type RosterPlayer } from './AddPlayerToCamp'
import { sellsSingleDays, wholeCampSeatsLeft } from '@/lib/flexible-camps'
import { loadCampSeats } from '@/lib/camp-seats'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { checkedInNow, checkinKey, dateDayId, datesBetween, CHECKIN_ACTIONS, type CheckinRow } from '@/lib/camp-checkin'
import { CAMP_BACKUP_ACTION, latestBackups } from '@/lib/camp-backup-contact'
import RosterClient, { type CampRosterBooking } from './RosterClient'
import CampWaitingList, { type WaitingPerson } from './CampWaitingList'
import { CAMP_WAITLIST_SOURCE, campMarker } from '@/lib/camp-waitlist'

function fmtDateRange(start: string, end: string): string {
  const s = new Date(start + 'T00:00:00Z')
  const e = new Date(end + 'T00:00:00Z')
  const sameDay = start === end
  if (sameDay) {
    return s.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
  }
  return `${s.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })} → ${e.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}`
}

export default async function CampDetailPage({
  params,
}: {
  params: Promise<{ campId: string }>
}) {
  const { campId } = await params
  const supabase = await createClient()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/signin')
  await requireFeature('camps')

  const { data: profile } = await supabase
    .from('profiles')
    .select('role, organisation_id')
    .eq('id', user.id)
    .single()
  if (!profile || !['admin', 'coach'].includes(profile.role as string)) {
    redirect('/dashboard')
  }
  const orgId = profile.organisation_id as string

  // Camp + cross-tenant guard.
  // Flexible Camps (Phase 3E) — booking_mode + flex_price_per_day are
  // added to the SELECT so the roster header + per-day breakdown can
  // render correctly. Both are nullable (default 'whole_camp' + null
  // via Phase 0 migration 095) so whole-camp reads remain unaffected.
  const { data: camp } = await supabase
    .from('camps')
    .select('*')
    .eq('id', campId)
    .maybeSingle()
  if (!camp || camp.organisation_id !== orgId) {
    redirect('/dashboard/camps')
  }
  // Flexible camp, or a whole-camp camp that also sells single days: both get the per-day register.
  const sellsDaysToo = sellsSingleDays(camp as { booking_mode?: string | null; flex_price_per_day?: number | null })
  const isFlexibleCamp = (camp as { booking_mode?: string | null }).booking_mode === 'flexible_days' || sellsDaysToo

  // Roster — newest first. Sprint 10: also pulls medical_info + child_age
  // for the workspace's safety badge + age column. Forward-compatible with
  // the Sprint 9 booking_source column (catches 42703).
  type BookingRow = {
    id: string
    child_name: string | null
    child_age: number | null
    parent_name: string | null
    parent_email: string | null
    parent_phone: string | null
    medical_info: string | null
    amount_paid: number | null
    payment_status: string
    booking_source: string | null
    photo_consent: boolean | null
    created_at: string
    early_dropoff?: boolean | null
    late_pickup?: boolean | null
  }
  let bookingsRaw: unknown[] | null = null
  // Early drop-off / stay later (migration 130). Tried first; without it the register reads as before.
  let firstAttempt: { data: unknown[] | null; error: unknown } = await supabase
    .from('camp_bookings')
    .select('id, child_name, child_age, parent_name, parent_email, parent_phone, medical_info, amount_paid, payment_status, booking_source, photo_consent, created_at, booking_mode, early_dropoff, late_pickup')
    .eq('camp_id', campId)
    .eq('organisation_id', orgId)
    .order('created_at', { ascending: false })
  if (firstAttempt.error && (firstAttempt.error as { code?: string }).code === '42703') firstAttempt = await supabase
    .from('camp_bookings')
    .select('id, child_name, child_age, parent_name, parent_email, parent_phone, medical_info, amount_paid, payment_status, booking_source, photo_consent, created_at, booking_mode')
    .eq('camp_id', campId)
    .eq('organisation_id', orgId)
    .order('created_at', { ascending: false })
  if (firstAttempt.error && (firstAttempt.error as { code?: string }).code === '42703') {
    const legacy = await supabase
      .from('camp_bookings')
      .select('id, child_name, child_age, parent_name, parent_email, parent_phone, medical_info, amount_paid, payment_status, created_at')
      .eq('camp_id', campId)
      .eq('organisation_id', orgId)
      .order('created_at', { ascending: false })
    bookingsRaw = (legacy.data || []) as unknown[]
  } else {
    bookingsRaw = (firstAttempt.data || []) as unknown[]
  }
  const bookings = (bookingsRaw || []) as BookingRow[]

  // ─── Flexible Camps (Phase 3E) — per-booking day data ─────────────
  // When the camp is flexible, load camp_days + camp_booking_days so
  // we can:
  //   • Show a list of booked dates on each booking row
  //   • Render a per-day breakdown ("who's coming Wednesday?")
  //   • Print a per-day register
  //
  // Whole-camp reads (booking_mode='whole_camp' or NULL) skip the
  // fetches entirely and downstream renders stay byte-identical.
  const bookingDayLabels = new Map<string, string[]>()
  type PerDayGroup = {
    dayId: string
    date: string
    label: string
    isAvailable: boolean
    children: { bookingId: string; childName: string | null; in: boolean }[]
  }
  const perDayGroups: PerDayGroup[] = []
  if (isFlexibleCamp) {
    const { data: campDayRows } = await supabase
      .from('camp_days')
      .select('id, date, is_available, sort_order')
      .eq('camp_id', campId)
      .order('sort_order', { ascending: true, nullsFirst: false })
      .order('date', { ascending: true })
    const dayRows = (campDayRows || []) as {
      id: string; date: string; is_available: boolean; sort_order: number | null
    }[]

    // Only load booking_days for bookings that are pending or paid —
    // cancelled/refunded shouldn't populate the register.
    const activeBookingIds = bookings
      .filter((b) => b.payment_status === 'pending' || b.payment_status === 'paid')
      .map((b) => b.id)
    let bookingDaysRows: { camp_booking_id: string; camp_day_id: string }[] = []
    if (activeBookingIds.length > 0) {
      const { data: bd } = await supabase
        .from('camp_booking_days')
        .select('camp_booking_id, camp_day_id')
        .in('camp_booking_id', activeBookingIds)
      bookingDaysRows = (bd || []) as { camp_booking_id: string; camp_day_id: string }[]
    }

    const bookingById = new Map(bookings.map((b) => [b.id, b]))
    const fmtDay = (iso: string) =>
      new Date(iso + 'T00:00:00Z').toLocaleDateString('en-GB', {
        weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC',
      })

    // Build per-booking day label list.
    const dayLabelById = new Map(dayRows.map((d) => [d.id, fmtDay(d.date)]))
    for (const row of bookingDaysRows) {
      const label = dayLabelById.get(row.camp_day_id)
      if (!label) continue
      const arr = bookingDayLabels.get(row.camp_booking_id) || []
      arr.push(label)
      bookingDayLabels.set(row.camp_booking_id, arr)
    }
    // Sort each booking's label list by date order (they came in
    // via arbitrary join order — re-sort using the day-index we know).
    const dayIndexById = new Map(dayRows.map((d, i) => [d.id, i]))
    for (const [bookingId, _labels] of bookingDayLabels) {
      const rowsForBooking = bookingDaysRows.filter((r) => r.camp_booking_id === bookingId)
      rowsForBooking.sort((a, b) => (dayIndexById.get(a.camp_day_id) ?? 0) - (dayIndexById.get(b.camp_day_id) ?? 0))
      bookingDayLabels.set(
        bookingId,
        rowsForBooking
          .map((r) => dayLabelById.get(r.camp_day_id))
          .filter((v): v is string => !!v),
      )
    }

    // Build per-day groups for the "who's attending Wednesday" breakdown.
    const bookingsByDay = new Map<string, { bookingId: string; childName: string | null }[]>()
    for (const row of bookingDaysRows) {
      const booking = bookingById.get(row.camp_booking_id)
      if (!booking) continue
      const arr = bookingsByDay.get(row.camp_day_id) || []
      arr.push({ bookingId: booking.id, childName: booking.child_name })
      bookingsByDay.set(row.camp_day_id, arr)
    }
    // On a week-and-days camp a full-week booking is there every day.
    const weekChildren = sellsDaysToo
      ? bookings.filter((b) => (b.payment_status === 'pending' || b.payment_status === 'paid') && (b as { booking_mode?: string | null }).booking_mode !== 'flexible_days')
          .map((b) => ({ bookingId: b.id, childName: b.child_name }))
      : []
    // Who has been ticked in, per child per day (src/lib/camp-checkin.ts). Read with the
    // service role: this page has already checked the camp belongs to this academy, and a
    // coach must see the same ticks an admin does.
    const service = createServiceClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { autoRefreshToken: false, persistSession: false } })
    const { data: tickRows } = await service
      .from('audit_log')
      .select('action, entity_id, created_at, details')
      .eq('organisation_id', orgId)
      .in('action', CHECKIN_ACTIONS)
      .contains('details', { camp_id: campId })
      .order('created_at', { ascending: true })
      .limit(5000)
    const tickedIn = checkedInNow((tickRows || []) as CheckinRow[])
    for (const d of dayRows) {
      perDayGroups.push({
        dayId: d.id,
        date: d.date,
        label: fmtDay(d.date),
        isAvailable: d.is_available,
        children: [...weekChildren, ...(bookingsByDay.get(d.id) || [])].map((c) => ({ ...c, in: tickedIn.has(checkinKey(c.bookingId, d.id)) })),
      })
    }
  } else {
    // A whole-week camp: no day rows, so the register has one day per date of the camp and
    // every booked child is on each of them. Ticks are kept by date (src/lib/camp-checkin.ts).
    const service = createServiceClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { autoRefreshToken: false, persistSession: false } })
    const { data: tickRows } = await service
      .from('audit_log')
      .select('action, entity_id, created_at, details')
      .eq('organisation_id', orgId)
      .in('action', CHECKIN_ACTIONS)
      .contains('details', { camp_id: campId })
      .order('created_at', { ascending: true })
      .limit(5000)
    const tickedIn = checkedInNow((tickRows || []) as CheckinRow[])
    const everyone = bookings.filter((b) => b.payment_status === 'pending' || b.payment_status === 'paid').map((b) => ({ bookingId: b.id, childName: b.child_name }))
    const fmtDay = (iso: string) => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
    for (const iso of datesBetween(camp.start_date as string | null, camp.end_date as string | null)) {
      const id = dateDayId(iso)
      perDayGroups.push({ dayId: id, date: iso, label: fmtDay(iso), isAvailable: true, children: everyone.map((c) => ({ ...c, in: tickedIn.has(checkinKey(c.bookingId, id)) })) })
    }
  }

  // Sprint 10 — resolve parent profile IDs by email for the Send-to-all
  // deep-link. Same iLIKE-equivalent semantics as the webhook handler.
  const parentEmails = Array.from(
    new Set(
      bookings
        .map((b) => (b.parent_email || '').toLowerCase().trim())
        .filter((v) => v && !v.endsWith('@theplayerportal.net')),
    ),
  )
  const parentProfileIdByEmail = new Map<string, string>()
  if (parentEmails.length > 0) {
    const { data: parentProfiles } = await supabase
      .from('profiles')
      .select('id, email')
      .eq('organisation_id', orgId)
      .in('email', parentEmails)
    for (const p of parentProfiles || []) {
      const e = ((p as { email?: string | null }).email || '').toLowerCase()
      if (e) parentProfileIdByEmail.set(e, (p as { id: string }).id)
    }
  }

  // Academy display name for the WhatsApp templates.
  const { data: orgRow } = await supabase
    .from('organisations')
    .select('name, slug')
    .eq('id', orgId)
    .maybeSingle()
  const academyName = (orgRow as { name?: string | null } | null)?.name || 'this academy'
  const academySlug = (orgRow as { slug?: string | null } | null)?.slug || ''

  // Each booking's backup contact (src/lib/camp-backup-contact.ts). Read with the service role: this
  // page has already checked the camp belongs to this academy.
  const backups = bookings.length === 0 ? new Map<string, { name: string; phone: string }>() : latestBackups((((await createServiceClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { autoRefreshToken: false, persistSession: false } })
    .from('audit_log').select('entity_id, created_at, details').eq('action', CAMP_BACKUP_ACTION).in('entity_id', bookings.map((b) => b.id))).data) || []) as { entity_id: string; created_at: string; details: unknown }[])

  // Build the RosterClient input.
  // Families missing a backup contact or a date of birth (for "Ask for missing details").
  const missingCount = profile.role === 'admin' ? (await missingDetails(createServiceClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!), campId)).length : 0
  const rosterBookings: CampRosterBooking[] = bookings.map((b) => ({
    id: b.id,
    child_name: b.child_name,
    child_age: b.child_age,
    parent_name: b.parent_name,
    parent_email: b.parent_email,
    parent_phone: b.parent_phone,
    backup_name: backups.get(b.id)?.name ?? null,
    backup_phone: backups.get(b.id)?.phone ?? null,
    parent_profile_id: parentProfileIdByEmail.get((b.parent_email || '').toLowerCase()) || null,
    medical_info: b.medical_info,
    amount_paid: b.amount_paid,
    payment_status: b.payment_status,
    booking_source: b.booking_source,
    photo_consent: b.photo_consent ?? null,
    created_at: b.created_at,
    early_dropoff: b.early_dropoff === true,
    late_pickup: b.late_pickup === true,
    // Flexible Camps (Phase 3E) — day list for flexible bookings.
    // Undefined for whole-camp bookings; RosterClient renders "—".
    selected_day_labels: bookingDayLabels.get(b.id) || null,
  }))

  // Move Camp Booking Phase 1 — load every other published, future camp in
  // the org with capacity remaining, plus its current booked count, so the
  // RosterClient modal can show a clean target-camp picker. The server
  // route re-validates everything; this list is purely a UX hint.
  const todayISO = new Date().toISOString().split('T')[0]
  const { data: otherCamps } = await supabase
    .from('camps')
    .select('id, name, start_date, end_date, location, max_capacity, price, early_bird_price, early_bird_deadline')
    .eq('organisation_id', orgId)
    .eq('is_published', true)
    .neq('id', campId)
    .gte('start_date', todayISO)
    .order('start_date', { ascending: true })
  const targetCampIds = (otherCamps || []).map((c) => c.id as string)
  const targetBookedCounts = new Map<string, number>()
  if (targetCampIds.length > 0) {
    const { data: targetBookings } = await supabase
      .from('camp_bookings')
      .select('camp_id, payment_status')
      .in('camp_id', targetCampIds)
      .in('payment_status', ['pending', 'paid'])
    for (const b of targetBookings || []) {
      const cid = (b as { camp_id: string }).camp_id
      targetBookedCounts.set(cid, (targetBookedCounts.get(cid) || 0) + 1)
    }
  }
  const eligibleTargetCamps = (otherCamps || []).map((c) => {
    const earlyBirdActive =
      (c.early_bird_price as number | null) != null &&
      (c.early_bird_deadline as string | null) != null &&
      todayISO <= (c.early_bird_deadline as string)
    const effectivePrice = earlyBirdActive
      ? Number(c.early_bird_price)
      : Number((c.price as number | null) ?? 0)
    const cap = (c.max_capacity as number | null) ?? 0
    const bookedCount = targetBookedCounts.get(c.id as string) ?? 0
    return {
      id: c.id as string,
      name: c.name as string,
      start_date: c.start_date as string | null,
      end_date: c.end_date as string | null,
      location: c.location as string | null,
      capacity: cap,
      booked: bookedCount,
      effective_price: Math.round(effectivePrice * 100) / 100,
    }
  })

  // Stats — exclude cancelled, count pending+paid as "booked"
  const booked = bookings.filter((b) => ['pending', 'paid'].includes(b.payment_status))
  const paid = bookings.filter((b) => b.payment_status === 'paid')
  const revenue = paid.reduce((sum, b) => sum + Number(b.amount_paid || 0), 0)
  const capacity = (camp.max_capacity as number) || 0
  // Week-and-days camp: the spaces left for a FULL WEEK are set by the busiest day
  // (week bookings plus that day's day bookings), not by the number of rows.
  const remaining = capacity > 0
    ? (sellsDaysToo ? wholeCampSeatsLeft(await loadCampSeats(supabase, campId, capacity)) : Math.max(0, capacity - booked.length))
    : null

  // Player picker — every player in the org NOT already booked onto this
  // camp (by child-name match). The picker also stays useful for academies
  // with hundreds of players because the client-side filter trims as you type.
  const bookedChildNames = new Set(
    bookings.map((b) => (b.child_name || '').trim()).filter(Boolean),
  )
  const { data: allPlayers } = await supabase
    .from('players')
    .select('id, first_name, last_name, parent_id')
    .eq('organisation_id', orgId)
    .order('first_name')
  const parentIds = Array.from(
    new Set((allPlayers || []).map((p) => (p as { parent_id?: string | null }).parent_id).filter((v): v is string => !!v)),
  )
  const parentNameById = new Map<string, string>()
  if (parentIds.length > 0) {
    const { data: parents } = await supabase
      .from('profiles')
      .select('id, full_name')
      .in('id', parentIds)
    for (const p of parents || []) {
      parentNameById.set(p.id as string, (p as { full_name?: string | null }).full_name || 'Parent')
    }
  }
  const availablePlayers: RosterPlayer[] = (allPlayers || [])
    .map((p) => ({
      id: p.id as string,
      first_name: (p as { first_name?: string }).first_name || '',
      last_name: (p as { last_name?: string }).last_name || '',
      parentName: (p as { parent_id?: string | null }).parent_id ? parentNameById.get((p as { parent_id: string }).parent_id) || null : null,
    }))
    .filter((p) => !bookedChildNames.has(`${p.first_name} ${p.last_name}`.trim()))

  // Waiting list: people who asked for a place after the camp filled. Read-only here.
  const { data: waitRows } = await supabase
    .from('leads')
    .select('id, first_name, last_name, email, phone, child_name, child_age, status, notes, created_at')
    .eq('organisation_id', orgId)
    .eq('source', CAMP_WAITLIST_SOURCE)
    .ilike('notes', `%${campMarker(camp.id as string)}%`)
    .not('status', 'in', '(enrolled,lost)')
    .order('created_at', { ascending: true })
    .limit(200)
  const waiting: WaitingPerson[] = ((waitRows || []) as Array<{ id: string; first_name: string; last_name: string | null; email: string | null; phone: string | null; child_name: string | null; child_age: number | null; notes: string | null; created_at: string }>).map((l) => ({
    id: l.id,
    parentName: `${l.first_name} ${l.last_name || ''}`.trim(),
    childName: l.child_name, childAge: l.child_age, email: l.email, phone: l.phone,
    joined: new Date(l.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/London' }),
    invited: (l.notes || '').includes('Invited to book'),
  }))

  return (
    <div className="space-y-6 p-6 lg:p-8">
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 text-sm text-white/50">
        <Link href="/dashboard/camps" className="hover:text-[#4ecde6] transition-colors">Camps</Link>
        <span>/</span>
        <span className="text-white/80">{camp.name}</span>
      </div>

      {/* Header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-white">{camp.name}</h1>
          <div className="flex items-center gap-3 mt-1 text-sm text-white/55 flex-wrap">
            <span>{fmtDateRange(camp.start_date as string, camp.end_date as string)}</span>
            {camp.location && <span>· {camp.location}</span>}
            {sellsDaysToo ? (
              <span>· £{Number(camp.price).toFixed(0)} full week or £{Number((camp as { flex_price_per_day: number }).flex_price_per_day).toFixed(0)} per day</span>
            ) : isFlexibleCamp && (camp as { flex_price_per_day?: number | null }).flex_price_per_day != null ? (
              <span>· £{Number((camp as { flex_price_per_day: number }).flex_price_per_day).toFixed(0)} per day</span>
            ) : camp.price != null ? (
              <span>· £{Number(camp.price).toFixed(0)} per place</span>
            ) : null}
            {isFlexibleCamp && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#4ecde6]/15 text-[#4ecde6]">Flexible days</span>
            )}
            {!camp.is_published && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-amber-500/20 text-amber-300">Draft</span>
            )}
          </div>
        </div>
        <AddPlayerToCamp
          campId={camp.id as string}
          campName={camp.name as string}
          players={availablePlayers}
        />
      </div>

      {/* Stats — 4 cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3" data-testid="camp-roster-stats">
        <StatCard label="Booked players" value={String(booked.length)} tone="white" testId="stat-booked" />
        <StatCard label="Total booked" value={String(bookings.length)} tone="muted" testId="stat-total" />
        <StatCard label="Remaining spaces" value={remaining === null ? '—' : String(remaining)} tone={remaining === 0 ? 'red' : 'cyan'} testId="stat-remaining" />
        <StatCard label="Revenue collected" value={`£${revenue.toFixed(2)}`} tone="green" testId="stat-revenue" />
      </div>

      <CampWaitingList campId={camp.id as string} people={waiting} isFull={remaining === 0} canInvite={profile.role === 'admin'} />

      {/* Sprint 10 — Roster Workspace.
          Search · Send-to-all · Print · CSV · WhatsApp · Resend confirmation.
          All client-side interactivity lives in RosterClient. */}
      <RosterClient
        campId={camp.id as string}
        campName={camp.name as string}
        academyName={academyName}
        academySlug={academySlug}
        bookings={rosterBookings}
        eligibleTargetCamps={eligibleTargetCamps}
        sourceCampPrice={(camp.price as number | null) ?? 0}
        callerIsAdmin={profile.role === 'admin'}
        missingDetailsCount={missingCount}
        // Flexible Camps (Phase 3E). isFlexibleCamp gates the per-day
        // breakdown section + the "Days" column in the roster. When
        // false (whole-camp), RosterClient renders exactly as before.
        isFlexibleCamp={isFlexibleCamp}
        perDayGroups={perDayGroups}
        earlyDropoffTime={(camp as { early_dropoff_time?: string | null }).early_dropoff_time ?? null}
        latePickupTime={(camp as { late_pickup_time?: string | null }).late_pickup_time ?? null}
      />
    </div>
  )
}

function StatCard({
  label,
  value,
  tone,
  testId,
}: {
  label: string
  value: string
  tone: 'white' | 'green' | 'cyan' | 'red' | 'muted'
  testId: string
}) {
  const toneClass: Record<typeof tone, string> = {
    white: 'text-white',
    green: 'text-emerald-400',
    cyan: 'text-[#4ecde6]',
    red: 'text-red-400',
    muted: 'text-white/60',
  } as Record<typeof tone, string>
  return (
    <div
      className="rounded-xl border border-white/[0.08] bg-[#0f1a2b] p-4"
      data-testid={testId}
    >
      <div className="text-[10px] text-white/40 uppercase tracking-wider font-bold">{label}</div>
      <div className={`text-2xl font-bold mt-1 ${toneClass[tone]}`}>{value}</div>
    </div>
  )
}

