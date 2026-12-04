import { campDetailsProblem } from '@/lib/camp-booking-details'
import { backupContactProblem, saveBackupContact } from '@/lib/camp-backup-contact'
import { NextRequest, NextResponse } from 'next/server'
import { stripe } from '@/lib/stripe'
import { createClient } from '@supabase/supabase-js'
import { mapStripeCheckoutError } from '@/lib/stripe-errors'
import { isConnectChargeReady, CONNECT_NOT_READY_MESSAGE } from '@/lib/connect-readiness'
import { evaluatePromo, applyPromoPence, type PromoRow } from '@/lib/promo'
import { sellsSingleDays, wholeCampSeatsLeft } from '@/lib/flexible-camps'
import { loadCampSeats } from '@/lib/camp-seats'
import { checkBookingDetails, cleanContactFields } from '@/lib/booking-guard'
import { checkLeadEmail } from '@/lib/lead-email-checks'
import { campExtrasCharge, campExtrasOffered, earlyDropoffLabel, latePickupLabel, bookingExtrasLine } from '@/lib/camp-extras'
import { campDayCount } from '@/lib/camps-edit'

// Parent-facing money route: give it real headroom instead of the platform
// default. A timeout here surfaces to the parent as a mislabelled network
// error mid-payment; the cron routes already run at 300.
export const maxDuration = 60

// Use service-role client since public users (no auth) can book camps
function getServiceClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  )
}

export async function POST(request: NextRequest) {
  try {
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
      earlyDropoff,
      latePickup,
    } = body

    // Derive age from DOB so existing age-based logic keeps working.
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

    if (!campId || !parentName || !parentEmail || !childName) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
    }
    // Same door check as trials (src/lib/booking-guard.ts, 5 Nov 2026: fake "a / a@gmail.com" bookings).
    {
      const detailProblem = checkBookingDetails({ parentName: String(parentName), childName: String(childName), email: String(parentEmail), phone: String(parentPhone || '') })
      if (detailProblem) return NextResponse.json({ error: detailProblem }, { status: 400 })
      const emailProblem = await checkLeadEmail(String(parentEmail).trim(), 'your booking confirmation')
      if (emailProblem) return NextResponse.json({ error: emailProblem }, { status: 400 })
    }

    const supabase = getServiceClient()

    // Fetch camp details
    const { data: camp, error: campError } = await supabase
      .from('camps')
      .select('*')
      .eq('id', campId)
      .single()

    if (campError || !camp) {
      return NextResponse.json({ error: 'Camp not found' }, { status: 404 })
    }
    // The academy always comes from the camp itself, never from the request
    // (security audit 6 Nov 2026: another academy's 100% code could book this
    // camp at £0, filed under the wrong academy). flexible-camp-checkout already does this.
    if (organisationId !== camp.organisation_id) {
      return NextResponse.json({ error: 'Camp not found' }, { status: 404 })
    }

    // Refuse to take payment for an unpublished camp. Front-end pages already
    // hide unpublished camps, but the checkout API is a separate surface — a
    // parent with a stale link (e.g. one Jamie shared, then un-published)
    // could otherwise sail past the gate and pay for something not running.
    // Day-by-day camps are booked through the day checkout only. Their price, if
    // set, is the "all days" price the day checkout applies — never a week place.
    if (camp.booking_mode === 'flexible_days') {
      return NextResponse.json({ error: 'This camp is booked by the day. Pick your days on the camp page.' }, { status: 400 })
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
    if (camp.is_published === false) {
      return NextResponse.json({ error: 'This camp isn’t open for bookings.' }, { status: 404 })
    }

    // Refuse to book a camp whose start date has already passed.
    if (camp.start_date) {
      const today = new Date()
      today.setHours(0, 0, 0, 0)
      const startDate = new Date(`${camp.start_date}T00:00:00`)
      if (!isNaN(startDate.getTime()) && startDate < today) {
        return NextResponse.json({ error: 'This camp has already started.' }, { status: 400 })
      }
    }

    // Check capacity
    const { count: bookingCount } = await supabase
      .from('camp_bookings')
      .select('*', { count: 'exact', head: true })
      .eq('camp_id', campId)
      .in('payment_status', ['pending', 'paid'])

    if (camp.max_capacity && bookingCount != null && bookingCount >= camp.max_capacity) {
      return NextResponse.json({ error: 'Camp is full' }, { status: 400 })
    }
    // A camp that also sells single days: a week place needs a seat on EVERY day,
    // so the check is against the busiest day (week bookings + that day's bookings),
    // not the raw row count above, which would count a Monday-only booking as a week.
    if (sellsSingleDays(camp) && camp.max_capacity) {
      const left = wholeCampSeatsLeft(await loadCampSeats(supabase, campId, Number(camp.max_capacity)))
      if (left !== null && left <= 0) {
        return NextResponse.json({ error: 'The full week is sold out on at least one day. Single days may still be available.' }, { status: 400 })
      }
    }

    // ── Duplicate guard ──────────────────────────────────────────────────
    // The same parent booking the same child onto the same camp twice is a
    // double-click, not a second booking. On 8 Sep 2026 a parent did exactly
    // that: two identical rows in the same second, both unpaid, both holding
    // a seat. The flexible-camp route has had this guard since July; this one
    // did not. If the earlier booking is still unpaid, hand back its live
    // checkout link rather than minting another.
    const parentEmailNorm = String(parentEmail).trim().toLowerCase()
    const childNameNorm = String(childName).trim()
    const sameKid = (a: string | null | undefined) => (a || '').trim().toLowerCase() === childNameNorm.toLowerCase()
    // Older rows carry trailing spaces in child_name ("Brody Anderson "), so
    // compare in code after trimming rather than with a DB equality filter.
    const { data: parentRows } = await supabase
      .from('camp_bookings')
      .select('id, child_name, payment_status, stripe_session_id, created_at, early_dropoff, late_pickup')
      .eq('camp_id', campId)
      .ilike('parent_email', parentEmailNorm)
      .in('payment_status', ['pending', 'paid'])
      .order('created_at', { ascending: false })
    const rows = (parentRows || []) as { id: string; child_name: string | null; payment_status: string; stripe_session_id: string | null; early_dropoff?: boolean | null; late_pickup?: boolean | null }[]
    const prior = rows.find((r) => sameKid(r.child_name))
    if (prior?.payment_status === 'paid') {
      return NextResponse.json(
        { error: `${childNameNorm} is already booked onto this camp and paid for. If you want to add another child, enter their name.` },
        { status: 409 },
      )
    }
    // Same child, unpaid, but the parent has now changed early drop-off / stay later: the old
    // Stripe page has the old total, so close it and drop that unpaid row (as the academy's Remove
    // does), then book afresh below with the new total. Never two rows for one child.
    const offeredForResume = campExtrasOffered(camp)
    const wantEarly = earlyDropoff === true && !!offeredForResume.early
    const wantLate = latePickup === true && !!offeredForResume.late
    if (prior?.payment_status === 'pending' && (!!prior.early_dropoff !== wantEarly || !!prior.late_pickup !== wantLate)) {
      // Row first, then the page: so the "walked away from paying" alert finds nothing to report.
      await supabase.from('camp_bookings').delete().eq('id', prior.id).eq('payment_status', 'pending')
      if (prior.stripe_session_id) {
        try { await stripe.checkout.sessions.expire(prior.stripe_session_id) } catch { /* already closed */ }
      }
    } else if (prior?.payment_status === 'pending' && prior.stripe_session_id) {
      try {
        const existing = await stripe.checkout.sessions.retrieve(prior.stripe_session_id)
        if (existing.status === 'open' && existing.url) {
          // Same booking, same link — no second row, no second seat.
          if (hasBackup) await saveBackupContact(supabase, { organisationId: camp.organisation_id, bookingId: prior.id, name: backupName, phone: backupPhone, source: 'booking' })
          return NextResponse.json({ url: existing.url, bookingId: prior.id, resumed: true })
        }
      } catch {
        /* stale session id — fall through and create a fresh booking */
      }
    }

    // ── Sibling discount is for siblings ────────────────────────────────
    // The tickbox is client-side; a parent with one child on the camp was
    // ticking it and getting 10% off. Honour it only when this parent already
    // has ANOTHER child (a different name) booked or paid on this camp.
    const siblingEligible = Boolean(siblingDiscount) && rows.some((r) => !sameKid(r.child_name))

    // Calculate price
    let price = Number(camp.price) || 0
    const today = new Date().toISOString().split('T')[0]

    // Apply early bird pricing if applicable
    if (camp.early_bird_price && camp.early_bird_deadline && today <= camp.early_bird_deadline) {
      price = Number(camp.early_bird_price)
    }

    // Apply sibling discount only when a sibling actually exists on this camp
    if (siblingDiscount && siblingEligible && camp.sibling_discount_enabled && camp.sibling_discount_percent) {
      price = price * (1 - Number(camp.sibling_discount_percent) / 100)
    }

    // Apply a promo code if one was entered. A camp is a one-off charge applied
    // directly to the line-item amount (no Stripe single-coupon limit), so a
    // valid code STACKS on top of any early-bird/sibling reduction. Validated
    // server-side via the shared rules so the quoted price can't be gamed.
    // appliedPromoId rides in the session metadata; the webhook bumps
    // current_uses only once the payment actually succeeds.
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
        price = applyPromoPence(Math.round(price * 100), promoRow as PromoRow) / 100
        appliedPromoId = (promoRow as PromoRow).id
      }
    }

    price = Math.round(price * 100) / 100 // round to 2 decimal places

    // Camp extras (src/lib/camp-extras.ts): early drop-off / stay later, price per day x the camp's days,
    // full price (discounts above apply to the camp only). Days = the camp's days that are on, else every date.
    let campDays = campDayCount(String(camp.start_date || ''), String(camp.end_date || camp.start_date || ''))
    const offeredExtras = campExtrasOffered(camp)
    if (offeredExtras.early || offeredExtras.late) {
      const { count: onDays } = await supabase.from('camp_days').select('*', { count: 'exact', head: true }).eq('camp_id', campId).eq('is_available', true)
      if (onDays && onDays > 0) campDays = onDays
    }
    const extras = campExtrasCharge(camp, { early: earlyDropoff, late: latePickup }, campDays)
    const campPrice = price
    price = Math.round((campPrice + extras.amount) * 100) / 100

    // Compute terms_version_hash so we have an audit trail of which version
    // of the academy's T&Cs the parent agreed to (consent_given tickbox).
    let termsVersionHash: string | null = null
    if (consentGiven) {
      const { data: orgRow } = await supabase
        .from('organisations')
        .select('terms_text')
        .eq('id', organisationId)
        .single()
      const txt = (orgRow?.terms_text as string | null) || ''
      let h = 5381
      for (let i = 0; i < txt.length; i++) h = ((h << 5) + h) ^ txt.charCodeAt(i)
      termsVersionHash = (h >>> 0).toString(16) + '-' + txt.length
    }

    // Insert booking record
    const { data: booking, error: bookingError } = await supabase
      .from('camp_bookings')
      .insert({
        camp_id: campId,
        organisation_id: organisationId,
        parent_name: String(parentName).trim(),
        parent_email: parentEmailNorm,
        parent_phone: parentPhone || null,
        child_name: childNameNorm,
        child_age: derivedAge,
        child_dob: childDob || null,
        medical_info: medicalInfo || null,
        consent_given: consentGiven || false,
        amount_paid: price,
        payment_status: 'pending',
        ...(extras.early || extras.late ? { early_dropoff: extras.early, late_pickup: extras.late, extras_amount: extras.amount } : {}),
        terms_accepted_at: consentGiven ? new Date().toISOString() : null,
        terms_version_hash: termsVersionHash,
      })
      .select()
      .single()

    if (bookingError || !booking) {
      return NextResponse.json({ error: 'Failed to create booking' }, { status: 500 })
    }

    // The backup contact, now the booking exists. Never costs the parent their booking.
    if (hasBackup) await saveBackupContact(supabase, { organisationId: camp.organisation_id, bookingId: booking.id, name: backupName, phone: backupPhone, source: 'booking' })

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
        .eq('id', booking.id)
      if (photoErr) console.error('[camp-checkout] photo consent not recorded', photoErr.message)
    }

    // If free camp, mark as paid immediately
    if (price <= 0) {
      await supabase
        .from('camp_bookings')
        .update({ payment_status: 'paid' })
        .eq('id', booking.id)

      // Make the camp child a real player (migration 112). The webhook does
      // this for paid camps; free camps never reach it, so it happens here.
      // Best-effort — the booking is already paid.
      try {
        const { linkCampBookingToPlayer } = await import('@/lib/camp-player-link')
        const link = await linkCampBookingToPlayer(
          supabase,
          { ...booking, photo_consent: photoConsent === true || photoConsent === false ? photoConsent : null },
          { campName: (camp.name as string) || null },
        )
        if (link.skipped) console.warn('[camp-checkout:free_player_link] skipped:', booking.id, link.skipped)
      } catch (linkErr) {
        console.error('[camp-checkout:free_player_link] failed:', linkErr)
      }

      // Free camps short-circuit the Stripe webhook (no Checkout Session is
      // created), so the parent confirmation + academy notification emails
      // must be fired inline here. Mirrors the webhook's paid-camp branch
      // exactly so paid and free bookings produce the same email surface.
      //
      // Wrapped in try/catch — Resend failures must not roll back the
      // booking, which is already inserted and marked paid above. Errors
      // are logged for ops visibility; the parent still sees a success
      // response from the form.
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
        const datesLabel = startDateLabel
          ? (endDateLabel && endDateLabel !== startDateLabel ? `${startDateLabel} → ${endDateLabel}` : startDateLabel)
          : null

        const whatsappUrl = academyPhone
          ? buildWhatsappUrl(
              academyPhone,
              WA_TEMPLATES.parentToAcademyHi({ academyName, childName: childName || undefined }),
            )
          : null

        // ─── Parent confirmation (matches paid-camp webhook send) ───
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
            bookingReference: booking.id,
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
          console.error('[camp-checkout:free_parent_confirmation_email] failed:', emailErr)
        }

        // ─── Academy admin notification ───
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
            campDates: datesLabel,
            amountPaid: 'Free',
            dashboardUrl,
            extras: bookingExtrasLine(camp, { early_dropoff: extras.early, late_pickup: extras.late }),
          })
          await sendEmail({
            to: recipient,
            subject: adminTpl.subject,
            html: adminTpl.html,
          })
        } catch (emailErr) {
          console.error('[camp-checkout:free_admin_notification_email] failed:', emailErr)
        }
      } catch (emailBlockErr) {
        console.error('[camp-checkout:free_email_block] failed:', emailBlockErr)
      }

      return NextResponse.json({
        success: true,
        free: true,
        bookingId: booking.id,
      })
    }

    // ─── Route the payment to the academy's connected Stripe account ───
    // Camp fees belong to the academy, not the platform. Same model as
    // subscriptions + paid trials: transfer to their connected account and
    // take the platform fee from their plan tier.
    const { data: payoutOrg } = await supabase
      .from('organisations')
      .select('stripe_account_id, platform_plan_id')
      .eq('id', organisationId)
      .single()

    if (!payoutOrg?.stripe_account_id) {
      return NextResponse.json(
        { error: 'This academy is still finishing their setup. Camp bookings can\'t be paid for just yet.' },
        { status: 503 }
      )
    }

    // CONNECT READINESS PRE-FLIGHT — a connected account that can't take charges
    // yet (charges_enabled=false / transfers inactive) would fail mid-checkout.
    // Block here before any Stripe object is created. Mirrors the proven pre-flight
    // in /api/migration/confirm-checkout. Additive — fee/on_behalf_of/transfer_data
    // routing below is unchanged.
    if (!(await isConnectChargeReady(payoutOrg.stripe_account_id))) {
      return NextResponse.json({ error: CONNECT_NOT_READY_MESSAGE }, { status: 503 })
    }

    // Resolve the platform fee rate from the academy's plan tier (default 3.8%)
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
    const amountPence = Math.round(price * 100)
    const feeAmount = PLATFORM_FEE_RATE > 0 ? Math.round(amountPence * PLATFORM_FEE_RATE) : 0

    // Create Stripe Checkout Session
    const origin = request.headers.get('origin') || 'https://theplayerportal.net'
    const successUrl = `${origin}/book/${slug}/camps/${campId}?booked=1&booking=${booking.id}`
    const cancelUrl = `${origin}/book/${slug}/camps/${campId}?cancelled=1`

    const session = await stripe.checkout.sessions.create({
      customer_email: parentEmail,
      line_items: [
        {
          price_data: {
            currency: 'gbp',
            product_data: {
              name: camp.name,
              description: `${childName} - ${camp.name}`,
            },
            unit_amount: Math.round(campPrice * 100),
          },
          quantity: 1,
        },
        // Extras: one line each, price per day x days. Lines add up to amountPence exactly.
        ...(extras.early && offeredExtras.early ? [{
          price_data: { currency: 'gbp', product_data: { name: earlyDropoffLabel(offeredExtras.early.time), description: `${childName} - ${campDays} day${campDays === 1 ? '' : 's'}` }, unit_amount: Math.round(offeredExtras.early.price * 100) },
          quantity: campDays,
        }] : []),
        ...(extras.late && offeredExtras.late ? [{
          price_data: { currency: 'gbp', product_data: { name: latePickupLabel(offeredExtras.late.time), description: `${childName} - ${campDays} day${campDays === 1 ? '' : 's'}` }, unit_amount: Math.round(offeredExtras.late.price * 100) },
          quantity: campDays,
        }] : []),
      ],
      mode: 'payment',
      payment_intent_data: {
        // on_behalf_of brands the camp Checkout with the academy's Stripe
        // account name instead of the platform's, matching the subscribe +
        // trial flows for consistency.
        on_behalf_of: payoutOrg.stripe_account_id,
        ...(feeAmount > 0 ? { application_fee_amount: feeAmount } : {}),
        transfer_data: {
          destination: payoutOrg.stripe_account_id,
        },
      },
      success_url: successUrl,
      cancel_url: cancelUrl,
      metadata: {
        camp_booking_id: booking.id,
        camp_id: campId,
        child_name: childName,
        ...(appliedPromoId ? { promo_code_id: appliedPromoId } : {}),
      },
    })

    // Store stripe session on booking
    await supabase
      .from('camp_bookings')
      .update({ stripe_session_id: session.id })
      .eq('id', booking.id)

    return NextResponse.json({ url: session.url, bookingId: booking.id })
  } catch (err: unknown) {
    console.error('Camp checkout error:', err)
    return NextResponse.json({ error: mapStripeCheckoutError(err) }, { status: 500 })
  }
}
