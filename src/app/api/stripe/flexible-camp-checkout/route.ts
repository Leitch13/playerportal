// Flexible Camps — Phase 3A backend checkout.
//
// POST /api/stripe/flexible-camp-checkout
//
// Creates a pending flexible-days camp_bookings row (+ one
// camp_booking_days row per selected day) atomically via the RPC from
// migration 096, then opens a Stripe Checkout Session for the parent to
// pay. Every failure path either short-circuits before any DB write or
// compensates a partially-created booking so no ghost pending row can
// hold a seat.
//
// ─── Scope guards (all gated by FLEXIBLE_CAMPS_ENABLED === true) ───
//   * Whole-camp checkout (/api/stripe/camp-checkout) is completely
//     untouched.
//   * Parent UI is still blocked in Phase 3A — no page.tsx calls this
//     route. The route is only reachable by a hand-crafted POST until
//     Phase 3D wires the picker.
//   * Webhook is not yet aware of booking_mode='flexible_days' — the
//     existing session.metadata.camp_booking_id path will flip the
//     booking to 'paid' and send a whole-camp-shaped email. Emails +
//     day-aware payments-row description arrive in Phase 3C.

import { campDetailsProblem } from '@/lib/camp-booking-details'
import { backupContactProblem, saveBackupContact } from '@/lib/camp-backup-contact'
import { NextRequest, NextResponse } from 'next/server'
import { stripe } from '@/lib/stripe'
import { createClient } from '@supabase/supabase-js'
import { mapStripeCheckoutError } from '@/lib/stripe-errors'
import { isConnectChargeReady, CONNECT_NOT_READY_MESSAGE } from '@/lib/connect-readiness'
import { FLEXIBLE_CAMPS_ENABLED, BOOKING_MODE_FLEXIBLE_DAYS, sellsSingleDays, wholeCampDiscount, daySeatsLeft } from '@/lib/flexible-camps'
import { loadCampSeats } from '@/lib/camp-seats'
import { checkBookingDetails, cleanContactFields } from '@/lib/booking-guard'
import { checkLeadEmail } from '@/lib/lead-email-checks'
import { evaluatePromo, applyPromoPence, type PromoRow } from '@/lib/promo'
import { campExtrasCharge, campExtrasOffered, earlyDropoffLabel, latePickupLabel, bookingExtrasLine } from '@/lib/camp-extras'

// Parent-facing money route: give it real headroom instead of the platform
// default. A timeout here surfaces to the parent as a mislabelled network
// error mid-payment; the cron routes already run at 300.
export const maxDuration = 60

// Same service-role pattern as /api/stripe/camp-checkout. Anon parents
// can book, and RLS is bypassed by the connection so nothing about the
// booking depends on an elevated SQL function.
function getServiceClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// Payload sanity cap — a real camp has at most ~14 days. This protects
// against payload abuse without constraining any realistic use.
const MAX_SELECTED_DAYS = 60

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
function isUuid(v: unknown): v is string {
  return typeof v === 'string' && UUID_RE.test(v)
}

// djb2-XOR — same terms-audit hash used by /api/stripe/camp-checkout.
// Kept inline (not extracted to /lib) so a change in the whole-camp
// route can't accidentally alter the flexible route's audit trail, and
// vice-versa. Both hashes must match at the byte level so an org's
// terms_text produces the same hash regardless of which route wrote it.
function computeTermsHash(text: string): string {
  let h = 5381
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h) ^ text.charCodeAt(i)
  return (h >>> 0).toString(16) + '-' + text.length
}

function formatDayDescription(childName: string, dateIso: string): string {
  const d = new Date(dateIso + 'T00:00:00Z')
  const label = d.toLocaleDateString('en-GB', {
    weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC',
  })
  return `${childName} — ${label}`
}

type CampDayRow = {
  id: string
  date: string
  price: number | null
  max_capacity: number | null
  is_available: boolean
  sort_order: number | null
}

export async function POST(request: NextRequest) {
  try {
    // ─── 0. Feature flag ────────────────────────────────────────────
    // Second line of defence beyond the parent page's notFound(). When
    // the flag is off, this route pretends not to exist.
    if (!FLEXIBLE_CAMPS_ENABLED) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 })
    }

    // ─── 1. Body parse + required-field check ───────────────────────
    const body = cleanContactFields(await request.json())
    const {
      campId,
      organisationId,
      parentName,
      parentEmail,
      parentPhone,
      backupName,
      backupPhone,
      childName,
      childDob,
      medicalInfo,
      consentGiven,
      photoConsent,
      siblingDiscount,
      promoCode,
      slug,
      selectedCampDayIds,
      earlyDropoff,
      latePickup,
    } = body

    if (!campId || !organisationId || !parentName || !parentEmail || !childName || !slug) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
    }
    // Same door check as trials (src/lib/booking-guard.ts, 5 Nov 2026: fake "a / a@gmail.com" bookings).
    {
      const detailProblem = checkBookingDetails({ parentName: String(parentName), childName: String(childName), email: String(parentEmail), phone: String(parentPhone || '') })
      if (detailProblem) return NextResponse.json({ error: detailProblem }, { status: 400 })
      const emailProblem = await checkLeadEmail(String(parentEmail).trim(), 'your booking confirmation')
      if (emailProblem) return NextResponse.json({ error: emailProblem }, { status: 400 })
    }

    // ─── 2. selectedCampDayIds sanity (before any DB read) ──────────
    if (!Array.isArray(selectedCampDayIds) || selectedCampDayIds.length === 0) {
      return NextResponse.json({ error: 'Please select at least one day.' }, { status: 400 })
    }
    if (selectedCampDayIds.length > MAX_SELECTED_DAYS) {
      return NextResponse.json({ error: 'Too many days selected.' }, { status: 400 })
    }
    if (!selectedCampDayIds.every(isUuid)) {
      return NextResponse.json({ error: 'Invalid day id in selection.' }, { status: 400 })
    }
    const dedupedIds = Array.from(new Set(selectedCampDayIds as string[]))
    if (dedupedIds.length !== selectedCampDayIds.length) {
      return NextResponse.json({ error: 'Duplicate day ids in selection.' }, { status: 400 })
    }

    // ─── 3. Age derivation from DOB (matches whole-camp route) ──────
    let derivedAge: number | null = null
    if (childDob) {
      const dob = new Date(childDob)
      if (!isNaN(dob.getTime())) {
        const t = new Date()
        derivedAge = t.getFullYear() - dob.getFullYear()
        const m = t.getMonth() - dob.getMonth()
        if (m < 0 || (m === 0 && t.getDate() < dob.getDate())) derivedAge--
      }
    }

    const supabase = getServiceClient()

    // ─── 4. Camp fetch + mode/publish/org guards ────────────────────
    const { data: camp, error: campError } = await supabase
      .from('camps')
      .select('*')
      .eq('id', campId)
      .single()

    if (campError || !camp) {
      return NextResponse.json({ error: 'Camp not found' }, { status: 404 })
    }
    if (camp.is_published === false) {
      return NextResponse.json({ error: 'This camp isn’t open for bookings.' }, { status: 404 })
    }
    // A flexible camp, or a whole-camp camp that also sells single days.
    const sellsDaysToo = sellsSingleDays(camp)
    if (camp.booking_mode !== BOOKING_MODE_FLEXIBLE_DAYS && !sellsDaysToo) {
      return NextResponse.json({ error: 'This camp is not booked per-day.' }, { status: 400 })
    }
    if (camp.organisation_id !== organisationId) {
      return NextResponse.json({ error: 'Organisation mismatch.' }, { status: 400 })
    }
    // A booking must say who the child is and how to reach the parent: date of
    // birth, a phone number, and an answer to the medical question when the
    // camp asks it. Same rule as the form (src/lib/camp-booking-details.ts),
    // checked here so it cannot be skipped. Before anything is saved or charged.
    const detailsProblem = campDetailsProblem({ childDob, parentPhone, medicalInfo, collectMedical: camp.collect_medical_info === true })
    if (detailsProblem) {
      return NextResponse.json({ error: detailsProblem, code: 'camp_details_missing' }, { status: 400 })
    }
    // A backup contact (src/lib/camp-backup-contact.ts): refused if it is wrong, recorded if it is right.
    // Not yet refused when absent, so a parent with the old form still open can pay.
    const hasBackup = !!(backupName || backupPhone)
    if (hasBackup) {
      const backupProblem = backupContactProblem({ name: backupName, phone: backupPhone, parentPhone })
      if (backupProblem) return NextResponse.json({ error: backupProblem, code: 'camp_details_missing' }, { status: 400 })
    }
    // NOTE: flexible-days camps are booked per-day, so we do NOT block the
    // whole camp once its overall start_date has passed — a camp mid-run can
    // still be booked for the days that haven't happened yet. Past days are
    // rejected individually below (after the day rows are fetched), using the
    // UK calendar date. The whole-camp "already started" block still applies
    // to whole_camp bookings, but that lives in the separate camp-checkout
    // route — not here.

    // ─── 5. Fetch camp_days (pre-lock; RPC re-verifies inside lock) ─
    const { data: dayRowsRaw, error: daysError } = await supabase
      .from('camp_days')
      .select('id, date, price, max_capacity, is_available, sort_order')
      .eq('camp_id', campId)
      .in('id', dedupedIds)

    if (daysError) {
      return NextResponse.json({ error: 'Could not read camp days.' }, { status: 500 })
    }
    const dayRows = (dayRowsRaw || []) as CampDayRow[]
    if (dayRows.length !== dedupedIds.length) {
      return NextResponse.json({ error: 'Some selected days do not belong to this camp.' }, { status: 400 })
    }
    const unavailable = dayRows.filter((d) => !d.is_available)
    if (unavailable.length) {
      return NextResponse.json({
        error: 'Some selected days are no longer available. Please refresh and try again.',
        unavailableDayIds: unavailable.map((d) => d.id),
      }, { status: 400 })
    }

    // ─── Past-day guard (replaces the old whole-camp "already started" block) ─
    // A day is bookable if it is today or later. "today" is the UK calendar
    // date (Europe/London via en-CA → "YYYY-MM-DD"), NOT a UTC timestamp — so
    // a booking made late-evening UK time (when UTC has already rolled to the
    // next day) doesn't wrongly treat today as past, and a day that IS today
    // stays bookable. camp_days.date is a plain "YYYY-MM-DD" string, so a
    // lexical string compare is a correct date-only comparison (no time-of-day).
    const ukToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date())
    const pastDays = dayRows.filter((d) => String(d.date) < ukToday)
    if (pastDays.length) {
      return NextResponse.json({
        error: 'One or more selected days have already passed and can no longer be booked.',
        unavailableDayIds: pastDays.map((d) => d.id),
      }, { status: 400 })
    }

    // ─── Already-booked-day guard (double-submit protection) ────────
    // A child cannot hold the same day on the same camp twice. Without this,
    // a double-submit (or a parent re-running the form) creates a second
    // booking covering identical days, double-counting the seat on the
    // register. Matched on camp + child name + parent email, case/space
    // insensitive, against live bookings only (pending/paid) so a cancelled
    // booking can be re-made. Days NOT already held are still allowed, so a
    // parent legitimately returning to add extra days is unaffected.
    const { data: priorRows, error: priorError } = await supabase
      .from('camp_bookings')
      .select('id, booking_mode, camp_booking_days(camp_day_id)')
      .eq('camp_id', campId)
      .in('payment_status', ['pending', 'paid'])
      .ilike('child_name', childName.trim())
      .ilike('parent_email', parentEmail.trim())
    if (priorError) {
      return NextResponse.json({ error: 'Could not verify existing bookings.' }, { status: 500 })
    }
    // A child booked on the full week already has every day.
    if ((priorRows || []).some((b) => (b as { booking_mode?: string | null }).booking_mode === 'whole_camp')) {
      return NextResponse.json({ error: `${childName.trim()} is already booked on the full week of this camp.` }, { status: 409 })
    }
    const heldDayIds = new Set(
      (priorRows || []).flatMap((b) =>
        ((b as { camp_booking_days?: { camp_day_id: string }[] }).camp_booking_days || [])
          .map((d) => d.camp_day_id)
      )
    )
    const alreadyBooked = dayRows.filter((d) => heldDayIds.has(d.id))
    if (alreadyBooked.length) {
      return NextResponse.json({
        error:
          alreadyBooked.length === dedupedIds.length
            ? 'This child is already booked on the day(s) you selected.'
            : 'This child is already booked on some of the day(s) you selected. Please deselect those days.',
        unavailableDayIds: alreadyBooked.map((d) => d.id),
      }, { status: 409 })
    }

    // ─── 6. Minimum-days requirement ────────────────────────────────
    if (camp.flex_min_days != null && dedupedIds.length < Number(camp.flex_min_days)) {
      return NextResponse.json({
        error: `Please select at least ${camp.flex_min_days} day(s).`,
      }, { status: 400 })
    }

    // ─── 7. Per-day GROSS price resolution ──────────────────────────
    // Order matters — Stripe line items + camp_booking_days rows must
    // pair 1:1 with dedupedIds, so we index by id.
    const flatPerDay = camp.flex_price_per_day != null ? Number(camp.flex_price_per_day) : null
    const dayById = new Map<string, CampDayRow>()
    for (const row of dayRows) dayById.set(row.id, row)

    const orderedRows = dedupedIds.map((id) => dayById.get(id)!) as CampDayRow[]
    const perDayGross: number[] = []
    for (const row of orderedRows) {
      const rowPrice = row.price != null ? Number(row.price) : flatPerDay
      if (rowPrice == null || isNaN(rowPrice) || rowPrice < 0) {
        return NextResponse.json({ error: 'Invalid price on a selected day.' }, { status: 400 })
      }
      perDayGross.push(Math.round(rowPrice * 100) / 100)
    }
    const grossTotal = perDayGross.reduce((s, p) => s + p, 0)

    // ─── 7b. Week-and-days camp: seats and the all-days cap ─────────
    // Week bookings hold a seat on every day, which the day RPC cannot see
    // until migration 118 lands, so check here as well. And picking every
    // bookable day never costs more than the week price.
    let wholeCampCap = 0
    if (sellsDaysToo) {
      const seats = await loadCampSeats(supabase, campId, camp.max_capacity != null ? Number(camp.max_capacity) : null)
      const fullDays = orderedRows.filter((row) => { const left = daySeatsLeft(seats, row.id); return left !== null && left <= 0 })
      if (fullDays.length) {
        return NextResponse.json({ error: 'One or more selected days are now full.', unavailableDayIds: fullDays.map((d) => d.id) }, { status: 409 })
      }
      const { count: bookableDayCount } = await supabase.from('camp_days').select('*', { count: 'exact', head: true }).eq('camp_id', campId).eq('is_available', true)
      wholeCampCap = wholeCampDiscount({ perDayGross, bookableDayCount: bookableDayCount ?? 0, wholeCampPrice: camp.price != null ? Number(camp.price) : null })
    } else if (camp.price != null) {
      // Day-by-day camp with an "all days" price: picking every day that's on
      // costs that price, never more. Same rule as week-and-days camps.
      const { count: bookableDayCount } = await supabase.from('camp_days').select('*', { count: 'exact', head: true }).eq('camp_id', campId).eq('is_available', true)
      wholeCampCap = wholeCampDiscount({ perDayGross, bookableDayCount: bookableDayCount ?? 0, wholeCampPrice: Number(camp.price) })
    }

    // ─── 8. Sibling discount (whole-camp early-bird deliberately N/A) ─
    // Early-bird pricing is a whole-camp concept (single price) and is
    // deliberately NOT applied to flexible bookings. Only the sibling
    // discount ports over.
    // The tickbox is client-side and was honoured on its own — a parent with
    // one child got 10% off by ticking it. Same rule as the whole-camp route:
    // a sibling discount needs a sibling, i.e. a DIFFERENT child of this
    // parent already pending or paid on this camp. Trimmed comparison —
    // older rows carry trailing spaces in child_name.
    let siblingEligible = false
    if (siblingDiscount) {
      const thisKid = childName.trim().toLowerCase()
      const { data: familyRows } = await supabase
        .from('camp_bookings')
        .select('child_name')
        .eq('camp_id', campId)
        .ilike('parent_email', parentEmail.trim())
        .in('payment_status', ['pending', 'paid'])
      siblingEligible = ((familyRows || []) as { child_name: string | null }[])
        .some((r) => (r.child_name || '').trim().toLowerCase() !== thisKid)
    }
    let discountAmount = wholeCampCap
    if (siblingDiscount && siblingEligible && camp.sibling_discount_enabled && camp.sibling_discount_percent) {
      discountAmount += (grossTotal - wholeCampCap) * (Number(camp.sibling_discount_percent) / 100)
    }

    // Promo code — stacks on top of the sibling discount. Fold it into
    // discountAmount BEFORE netTotal so the RPC amount, platform fee and the
    // per-day apportioning downstream all stay consistent. Validated
    // server-side; appliedPromoId rides in session metadata → the existing
    // camp_booking_id webhook branch bumps current_uses on payment success.
    let appliedPromoId: string | null = null
    if (promoCode) {
      const codeUpper = String(promoCode).toUpperCase().trim()
      const { data: promoRow } = await supabase
        .from('promo_codes')
        .select('id, code, discount_type, discount_value, max_uses, current_uses, valid_from, valid_until, applies_to, active')
        .eq('organisation_id', organisationId)
        .eq('code', codeUpper)
        .maybeSingle()
      const check = evaluatePromo(promoRow as PromoRow | null, 'one_off')
      if (check.valid && promoRow) {
        const postSiblingPence = Math.round((grossTotal - discountAmount) * 100)
        const promoedPence = applyPromoPence(postSiblingPence, promoRow as PromoRow)
        discountAmount += (postSiblingPence - promoedPence) / 100
        appliedPromoId = (promoRow as PromoRow).id
      }
    }

    const netTotal = Math.round((grossTotal - discountAmount) * 100) / 100
    if (netTotal < 0) {
      return NextResponse.json({ error: 'Discount produced a negative total.' }, { status: 400 })
    }

    // Camp extras (src/lib/camp-extras.ts): early drop-off / stay later, price per day x days picked,
    // full price on top of the (discounted) days. payTotal is what the parent pays.
    const offeredExtras = campExtrasOffered(camp)
    const extras = campExtrasCharge(camp, { early: earlyDropoff, late: latePickup }, dedupedIds.length)
    const payTotal = Math.round((netTotal + extras.amount) * 100) / 100

    // ─── 9. Terms version hash (T&C audit) ──────────────────────────
    let termsVersionHash: string | null = null
    if (consentGiven) {
      const { data: orgRow } = await supabase
        .from('organisations')
        .select('terms_text')
        .eq('id', organisationId)
        .single()
      const txt = (orgRow?.terms_text as string | null) || ''
      termsVersionHash = computeTermsHash(txt)
    }

    // ─── 10. Atomic RPC: capacity check + booking + booking_days ────
    // Snapshotting GROSS per-day amounts (perDayGross). Any total-level
    // discount is applied only on the parent camp_bookings.amount_paid,
    // so future partial-refund apportioning can recover the pre-discount
    // per-day rate.
    const { data: rpcData, error: rpcError } = await supabase.rpc('book_flexible_camp_days', {
      p_camp_id: campId,
      p_organisation_id: organisationId,
      p_parent_name: parentName,
      p_parent_email: parentEmail,
      p_parent_phone: parentPhone || null,
      p_child_name: childName,
      p_child_age: derivedAge,
      p_child_dob: childDob || null,
      p_medical_info: medicalInfo || null,
      p_consent_given: !!consentGiven,
      p_terms_accepted_at: consentGiven ? new Date().toISOString() : null,
      p_terms_version_hash: termsVersionHash,
      p_amount_total: payTotal,
      p_selected_day_ids: dedupedIds,
      p_per_day_amounts: perDayGross,
      p_booking_source: 'public_checkout',
    })

    if (rpcError) {
      const msg = rpcError.message || ''
      if (msg.startsWith('day_full:')) {
        const dayId = msg.replace('day_full:', '').trim()
        return NextResponse.json({
          error: 'One of the selected days has just become full. Please refresh and try again.',
          fullDayIds: [dayId],
        }, { status: 400 })
      }
      if (msg.includes('day_unavailable')) {
        return NextResponse.json({ error: 'One of the selected days is no longer available.' }, { status: 400 })
      }
      if (msg.includes('invalid_day_ids')) {
        return NextResponse.json({ error: 'One or more selected days are invalid for this camp.' }, { status: 400 })
      }
      if (msg.includes('no_days_selected')) {
        return NextResponse.json({ error: 'Please select at least one day.' }, { status: 400 })
      }
      console.error('[flexible-camp-checkout] RPC error:', rpcError)
      return NextResponse.json({ error: 'Booking could not be created. Please try again.' }, { status: 500 })
    }

    const bookingId = rpcData as unknown as string
    if (!isUuid(bookingId)) {
      console.error('[flexible-camp-checkout] RPC returned invalid booking id:', rpcData)
      return NextResponse.json({ error: 'Booking could not be created. Please try again.' }, { status: 500 })
    }

    // The extras ticked, on the booking (amount_paid already includes them via payTotal).
    if (extras.early || extras.late) {
      const { error: extrasErr } = await supabase
        .from('camp_bookings')
        .update({ early_dropoff: extras.early, late_pickup: extras.late, extras_amount: extras.amount })
        .eq('id', bookingId)
      if (extrasErr) {
        // The charge would include extras the register can't show: refuse rather than take it.
        await supabase.from('camp_bookings').delete().eq('id', bookingId)
        console.error('[flexible-camp-checkout] extras not recorded', extrasErr.message)
        return NextResponse.json({ error: 'Booking could not be created. Please try again.' }, { status: 500 })
      }
    }

    // The backup contact, now the booking exists. Never costs the parent their booking.
    if (hasBackup) await saveBackupContact(supabase, { organisationId: camp.organisation_id, bookingId, name: backupName, phone: backupPhone, source: 'booking' })

    // Photo & video consent (migration 111). Best-effort, AFTER the booking
    // exists: a failure here is logged and must never cost the parent their
    // booking. Strict boolean check so an absent field never writes false.
    if (photoConsent === true || photoConsent === false) {
      const { error: photoErr } = await supabase
        .from('camp_bookings')
        .update({
          photo_consent: photoConsent,
          photo_consent_at: new Date().toISOString(),
          photo_consent_source: 'booking',
        })
        .eq('id', bookingId)
      if (photoErr) console.error('[flexible-camp-checkout] photo consent not recorded', photoErr.message)
    }

    // ─── 11. Free-camp short-circuit ────────────────────────────────
    // netTotal = 0 (all days had price 0, or discount reduced to 0).
    // Mark paid inline. Since Stripe is bypassed on the free path,
    // the webhook never fires — so we must send the parent + admin
    // emails inline here, mirroring the whole-camp free-camp branch
    // in /api/stripe/camp-checkout. Phase 3B templates render the
    // "Days (N)" list when `selectedDays` is provided.
    //
    // Errors are logged (not thrown): the booking is already inserted
    // and marked paid, and a Resend failure must not roll back it.
    if (payTotal <= 0) {
      await supabase
        .from('camp_bookings')
        .update({ payment_status: 'paid' })
        .eq('id', bookingId)

      // Make the camp child a real player (migration 112). The webhook does
      // this for paid camps; free camps never reach it, so it happens here.
      // Re-read the booking rather than trust local form variables — the RPC
      // is what wrote it. Best-effort: the booking is already paid.
      try {
        const { linkCampBookingToPlayer } = await import('@/lib/camp-player-link')
        const { data: paidBooking } = await supabase
          .from('camp_bookings')
          .select('id, organisation_id, parent_name, parent_email, parent_phone, child_name, child_dob, medical_info, photo_consent, player_id')
          .eq('id', bookingId)
          .maybeSingle()
        if (paidBooking) {
          const link = await linkCampBookingToPlayer(supabase, paidBooking, { campName: (camp.name as string) || null })
          if (link.skipped) console.warn('[flexible-camp-checkout:free_player_link] skipped:', bookingId, link.skipped)
        }
      } catch (linkErr) {
        console.error('[flexible-camp-checkout:free_player_link] failed:', linkErr)
      }

      const selectedDayLabels = orderedRows.map((row) =>
        new Date(row.date + 'T00:00:00Z').toLocaleDateString('en-GB', {
          weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC',
        }),
      )

      try {
        const [
          { sendEmail },
          { campBookingConfirmationEmail, newCampBookingAdminEmail },
          { buildWhatsappUrl, WA_TEMPLATES },
        ] = await Promise.all([
          import('@/lib/email'),
          import('@/lib/email-templates'),
          import('@/lib/whatsapp'),
        ])

        const { data: orgRow } = await supabase
          .from('organisations')
          .select('name, contact_email, contact_phone')
          .eq('id', organisationId)
          .maybeSingle()
        const academyName = (orgRow as { name?: string | null } | null)?.name || 'Your academy'
        const academyEmail = (orgRow as { contact_email?: string | null } | null)?.contact_email || null
        const academyPhone = (orgRow as { contact_phone?: string | null } | null)?.contact_phone || null

        const fmtDate = (iso: string | null) =>
          iso
            ? new Date(iso + 'T00:00:00Z').toLocaleDateString('en-GB', {
                weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
              })
            : ''
        const startDateLabel = fmtDate(camp.start_date as string | null)
        const endDateLabel = fmtDate(camp.end_date as string | null) || startDateLabel

        const whatsappUrl = academyPhone
          ? buildWhatsappUrl(
              academyPhone,
              WA_TEMPLATES.parentToAcademyHi({ academyName, childName: childName || undefined }),
            )
          : null

        try {
          const tpl = campBookingConfirmationEmail({
            parentName: parentName || 'there',
            childName: childName || 'your child',
            campName: camp.name as string,
            startDate: startDateLabel,
            endDate: endDateLabel,
            amountPaid: 'Free',
            academyName,
            academyContactEmail: academyEmail,
            academyContactPhone: academyPhone,
            whatsappUrl,
            bookingReference: bookingId,
            selectedDays: selectedDayLabels,
            extras: bookingExtrasLine(camp, { early_dropoff: extras.early, late_pickup: extras.late }),
          })
          await sendEmail({
            to: parentEmail,
            subject: tpl.subject,
            html: tpl.html,
            fromName: academyName,
            replyTo: academyEmail || undefined,
          })
        } catch (emailErr) {
          console.error('[flexible-camp-checkout:free_parent_confirmation_email] failed:', emailErr)
        }

        try {
          const recipient =
            academyEmail ||
            process.env.ADMIN_NOTIFICATION_EMAIL ||
            'johnleitch970@gmail.com'
          const origin = request.headers.get('origin') || 'https://theplayerportal.net'
          const dashboardUrl = `${origin}/dashboard/camps/${campId}`
          const adminTpl = newCampBookingAdminEmail({
            academyName,
            parentName: parentName || '—',
            parentEmail,
            parentPhone: parentPhone || null,
            childName: childName || '—',
            campName: camp.name as string,
            campDates: startDateLabel
              ? (endDateLabel && endDateLabel !== startDateLabel ? `${startDateLabel} → ${endDateLabel}` : startDateLabel)
              : null,
            amountPaid: 'Free',
            dashboardUrl,
            selectedDays: selectedDayLabels,
            extras: bookingExtrasLine(camp, { early_dropoff: extras.early, late_pickup: extras.late }),
          })
          await sendEmail({
            to: recipient,
            subject: adminTpl.subject,
            html: adminTpl.html,
          })
        } catch (emailErr) {
          console.error('[flexible-camp-checkout:free_admin_notification_email] failed:', emailErr)
        }
      } catch (emailBlockErr) {
        console.error('[flexible-camp-checkout:free_email_block] failed:', emailBlockErr)
      }

      return NextResponse.json({
        success: true,
        free: true,
        bookingId,
      })
    }

    // ─── 12. Connect routing (mirrors whole-camp behaviour byte-for-byte) ─
    const { data: payoutOrg } = await supabase
      .from('organisations')
      .select('stripe_account_id, platform_plan_id')
      .eq('id', organisationId)
      .single()

    if (!payoutOrg?.stripe_account_id) {
      // Compensating delete — cascade drops camp_booking_days rows via
      // ON DELETE CASCADE from Phase 0.
      await supabase.from('camp_bookings').delete().eq('id', bookingId)
      return NextResponse.json(
        { error: 'This academy is still finishing their setup. Camp bookings can\'t be paid for just yet.' },
        { status: 503 },
      )
    }

    if (!(await isConnectChargeReady(payoutOrg.stripe_account_id))) {
      await supabase.from('camp_bookings').delete().eq('id', bookingId)
      return NextResponse.json({ error: CONNECT_NOT_READY_MESSAGE }, { status: 503 })
    }

    // ─── 13. Platform fee resolution ────────────────────────────────
    let PLATFORM_FEE_RATE = 0.038
    if (payoutOrg.platform_plan_id) {
      const { data: platformPlan } = await supabase
        .from('platform_plans')
        .select('transaction_fee_percent')
        .eq('id', payoutOrg.platform_plan_id)
        .single()
      if (platformPlan) {
        PLATFORM_FEE_RATE = Number(platformPlan.transaction_fee_percent) / 100
      }
    }
    const netTotalPence = Math.round(netTotal * 100)
    const payTotalPence = Math.round(payTotal * 100)
    const feeAmount = PLATFORM_FEE_RATE > 0 ? Math.round(payTotalPence * PLATFORM_FEE_RATE) : 0

    // ─── 14. Apportion any discount across days for Stripe line items ─
    // Stripe Checkout Sessions do NOT support negative line-item amounts,
    // so we can't add a separate "sibling discount" line. Instead we
    // apportion the discount proportionally per day and correct any
    // rounding drift on the last item so the line-item sum equals
    // netTotalPence exactly.
    //
    // camp_booking_days.amount_paid keeps the GROSS snapshot (perDayGross)
    // via the RPC — this apportioning affects only the Stripe receipt,
    // never the DB.
    const netPerDayPence: number[] = []
    if (discountAmount > 0 && grossTotal > 0) {
      for (const gross of perDayGross) {
        netPerDayPence.push(Math.round(gross * (netTotal / grossTotal) * 100))
      }
      const sum = netPerDayPence.reduce((s, p) => s + p, 0)
      const drift = netTotalPence - sum
      if (drift !== 0) {
        netPerDayPence[netPerDayPence.length - 1] += drift
      }
    } else {
      for (const gross of perDayGross) {
        netPerDayPence.push(Math.round(gross * 100))
      }
    }

    // ─── 15. Stripe Checkout Session ────────────────────────────────
    const origin = request.headers.get('origin') || 'https://theplayerportal.net'
    const successUrl = `${origin}/book/${slug}/camps/${campId}?booked=1&booking=${bookingId}`
    const cancelUrl = `${origin}/book/${slug}/camps/${campId}?cancelled=1`

    const lineItems = orderedRows.map((row, i) => ({
      price_data: {
        currency: 'gbp' as const,
        product_data: {
          name: camp.name as string,
          description: formatDayDescription(childName, row.date),
        },
        unit_amount: netPerDayPence[i],
      },
      quantity: 1,
    }))
    // Extras: one line each, price per day x days picked. Days + extras add up to payTotalPence.
    const dayCount = dedupedIds.length
    if (extras.early && offeredExtras.early) {
      lineItems.push({ price_data: { currency: 'gbp' as const, product_data: { name: earlyDropoffLabel(offeredExtras.early.time), description: `${childName} - ${dayCount} day${dayCount === 1 ? '' : 's'}` }, unit_amount: Math.round(offeredExtras.early.price * 100) }, quantity: dayCount })
    }
    if (extras.late && offeredExtras.late) {
      lineItems.push({ price_data: { currency: 'gbp' as const, product_data: { name: latePickupLabel(offeredExtras.late.time), description: `${childName} - ${dayCount} day${dayCount === 1 ? '' : 's'}` }, unit_amount: Math.round(offeredExtras.late.price * 100) }, quantity: dayCount })
    }

    let session
    try {
      session = await stripe.checkout.sessions.create({
        customer_email: parentEmail,
        line_items: lineItems,
        mode: 'payment',
        payment_intent_data: {
          // on_behalf_of + transfer_data are byte-for-byte identical to
          // whole-camp checkout — brands the payment with the academy's
          // Stripe account and routes funds to their connected account.
          on_behalf_of: payoutOrg.stripe_account_id,
          ...(feeAmount > 0 ? { application_fee_amount: feeAmount } : {}),
          transfer_data: {
            destination: payoutOrg.stripe_account_id,
          },
        },
        success_url: successUrl,
        cancel_url: cancelUrl,
        metadata: {
          // camp_booking_id preserved — the existing webhook's
          // metadata.camp_booking_id branch flips payment_status='paid'
          // mode-agnostically. Do NOT change this key name.
          camp_booking_id: bookingId,
          camp_id: campId,
          child_name: childName,
          ...(appliedPromoId ? { promo_code_id: appliedPromoId } : {}),
          // NEW for flexible bookings — Phase 3C will branch on this in
          // the webhook to fetch selected days for the email + payments
          // description.
          booking_mode: BOOKING_MODE_FLEXIBLE_DAYS,
          day_count: String(dedupedIds.length),
        },
      })
    } catch (stripeErr) {
      // ─── Compensating rollback ───
      // Stripe session creation failed after we inserted the pending
      // booking + booking_days rows. Delete the parent booking; the FK
      // ON DELETE CASCADE from Phase 0 drops the child camp_booking_days
      // rows. If cleanup itself fails we log and continue — the nightly
      // pending-cleanup cron (see Phase 3 plan) is the belt-and-braces.
      try {
        await supabase.from('camp_bookings').delete().eq('id', bookingId)
      } catch (cleanupErr) {
        console.error('[flexible-camp-checkout] rollback delete failed:', cleanupErr)
      }
      console.error('[flexible-camp-checkout] Stripe session create failed:', stripeErr)
      return NextResponse.json({ error: mapStripeCheckoutError(stripeErr) }, { status: 500 })
    }

    // ─── 16. Persist the session id on the booking ──────────────────
    await supabase
      .from('camp_bookings')
      .update({ stripe_session_id: session.id })
      .eq('id', bookingId)

    return NextResponse.json({ url: session.url, bookingId })
  } catch (err: unknown) {
    console.error('Flexible camp checkout error:', err)
    return NextResponse.json({ error: mapStripeCheckoutError(err) }, { status: 500 })
  }
}
