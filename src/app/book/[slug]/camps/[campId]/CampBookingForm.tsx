'use client'

import { campDetailsProblem, NOTHING_TO_REPORT } from '@/lib/camp-booking-details'
import { backupContactProblem } from '@/lib/camp-backup-contact'
import CampWaitlistForm from './CampWaitlistForm'
import CampExtrasPicker, { extrasTotal, type ExtrasChoice } from './CampExtrasPicker'
import { useState } from 'react'
import { applyPromoPence, type PromoRow } from '@/lib/promo'
import { postJson } from '@/lib/post-json'
import Link from 'next/link'

type Camp = {
  id: string
  organisation_id: string
  name: string
  start_date: string
  end_date: string
  daily_start_time: string | null
  daily_end_time: string | null
  location: string | null
  price: number | null
  early_bird_price: number | null
  early_bird_deadline: string | null
  sibling_discount_enabled: boolean
  sibling_discount_percent: number | null
  collect_medical_info: boolean
  require_consent: boolean
  max_capacity: number | null
  early_dropoff_time?: string | null
  early_dropoff_price?: number | string | null
  late_pickup_time?: string | null
  late_pickup_price?: number | string | null
}

type Props = {
  camp: Camp
  slug: string
  spotsLeft: number | null
  primaryColor: string
  bookingId?: string | null
  loggedInParent?: { name: string; email: string } | null
  existingChildren?: { id: string; firstName: string; lastName: string; dob: string | null }[]
  signInUrl?: string
  /** Days the extras are charged for (the camp's days that are on). */
  extrasDayCount?: number
}

function getCalendarLinks(camp: Camp) {
  const start = camp.start_date.replace(/-/g, '')
  const end = camp.end_date.replace(/-/g, '')
  const startTime = (camp.daily_start_time || '09:00').replace(':', '') + '00'
  const endTime = (camp.daily_end_time || '15:00').replace(':', '') + '00'
  const title = encodeURIComponent(camp.name)
  const loc = encodeURIComponent(camp.location || '')

  const googleUrl = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${title}&dates=${start}T${startTime}/${end}T${endTime}&location=${loc}`

  const icsContent = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'BEGIN:VEVENT',
    `DTSTART:${start}T${startTime}`,
    `DTEND:${end}T${endTime}`,
    `SUMMARY:${camp.name}`,
    `LOCATION:${camp.location || ''}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\n')

  const icsBlob = new Blob([icsContent], { type: 'text/calendar' })
  const icsUrl = URL.createObjectURL(icsBlob)

  return { googleUrl, icsUrl }
}

export default function CampBookingForm({ camp, slug, spotsLeft, primaryColor, bookingId, loggedInParent, existingChildren = [], signInUrl, extrasDayCount = 0 }: Props) {
  const [parentName, setParentName] = useState(loggedInParent?.name || '')
  const [parentEmail, setParentEmail] = useState(loggedInParent?.email || '')
  const [parentPhone, setParentPhone] = useState('')
  const [backupName, setBackupName] = useState('')
  const [backupPhone, setBackupPhone] = useState('')
  // '' = add a new child; otherwise the id of an existing child.
  const [selectedChildId, setSelectedChildId] = useState('')
  const [childName, setChildName] = useState('')
  const [childDob, setChildDob] = useState('')
  const [medicalInfo, setMedicalInfo] = useState('')
  // Ticked when there is nothing medical to tell us. Either this or some text is needed.
  const [medicalNone, setMedicalNone] = useState(false)
  const [consentGiven, setConsentGiven] = useState(false)
  // Photo & video consent (migration 111). '' = unanswered (blocks submit),
  // 'yes' / 'no' are sent as a boolean. Never defaulted.
  const [photoConsent, setPhotoConsent] = useState<'' | 'yes' | 'no'>('')
  const [siblingDiscount, setSiblingDiscount] = useState(false)
  const [extras, setExtras] = useState<ExtrasChoice>({ early: false, late: false })
  const [promoInput, setPromoInput] = useState('')
  const [promoApplied, setPromoApplied] = useState<{ code: string; discount_type: 'percentage' | 'fixed'; discount_value: number } | null>(null)
  const [promoMsg, setPromoMsg] = useState('')
  const [promoChecking, setPromoChecking] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  // When an existing child is picked, fill name + DOB from their record.
  function handleSelectChild(id: string) {
    setSelectedChildId(id)
    const kid = existingChildren.find((k) => k.id === id)
    if (kid) {
      setChildName(`${kid.firstName} ${kid.lastName}`.trim())
      setChildDob(kid.dob || '')
    } else {
      setChildName('')
      setChildDob('')
    }
  }
  const [booked, setBooked] = useState(!!bookingId)

  const today = new Date().toISOString().split('T')[0]
  const isEarlyBird = camp.early_bird_price && camp.early_bird_deadline && today <= camp.early_bird_deadline
  let currentPrice = isEarlyBird ? Number(camp.early_bird_price) : Number(camp.price || 0)

  if (siblingDiscount && camp.sibling_discount_enabled && camp.sibling_discount_percent) {
    currentPrice = currentPrice * (1 - Number(camp.sibling_discount_percent) / 100)
  }
  currentPrice = Math.round(currentPrice * 100) / 100

  // Promo code stacks on top of the early-bird/sibling price for the preview.
  // The server re-validates + re-computes on checkout, so this is display-only.
  const finalPrice = promoApplied
    ? applyPromoPence(Math.round(currentPrice * 100), {
        discount_type: promoApplied.discount_type,
        discount_value: promoApplied.discount_value,
      } as PromoRow) / 100
    : currentPrice
  // Early drop-off / stay later, full price on top (the checkout route works it out again).
  const totalPrice = Math.round((finalPrice + extrasTotal(camp, extras, extrasDayCount)) * 100) / 100

  const isFull = spotsLeft !== null && spotsLeft <= 0

  const applyPromo = async () => {
    const code = promoInput.trim()
    if (!code) return
    setPromoChecking(true)
    setPromoMsg('')
    try {
      const res = await fetch('/api/promo/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, context: 'one_off', slug, amountPence: Math.round(currentPrice * 100) }),
      })
      const d = await res.json()
      if (d.valid) {
        setPromoApplied({ code: d.code, discount_type: d.discount_type, discount_value: d.discount_value })
      } else {
        setPromoApplied(null)
        setPromoMsg(d.reason || 'Invalid code')
      }
    } catch {
      setPromoMsg('Could not check that code')
    } finally {
      setPromoChecking(false)
    }
  }

  const medicalAnswer = medicalNone ? NOTHING_TO_REPORT : medicalInfo
  // A saved child with no date of birth on record must be able to add one here.
  const savedChildDob = existingChildren.find((k) => k.id === selectedChildId)?.dob || ''
  const dobLocked = !!selectedChildId && !!savedChildDob

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isFull) return

    if (camp.require_consent && !consentGiven) {
      setError('You must accept the terms and consent to proceed.')
      return
    }
    const detailsProblem = campDetailsProblem({ childDob, parentPhone, medicalInfo: medicalAnswer, collectMedical: camp.collect_medical_info })
    if (detailsProblem) {
      setError(detailsProblem)
      return
    }
    const backupProblem = backupContactProblem({ name: backupName, phone: backupPhone, parentPhone })
    if (backupProblem) {
      setError(backupProblem)
      return
    }
    if (!photoConsent) {
      setError('Please tell us whether photos and video of your child are OK.')
      return
    }

    setError('')
    setLoading(true)

    try {
      const res = await postJson('/api/stripe/camp-checkout', {
        campId: camp.id,
        organisationId: camp.organisation_id,
        parentName,
        parentEmail,
        parentPhone,
        backupName,
        backupPhone,
        childName,
        childDob,
        medicalInfo: medicalAnswer,
        consentGiven,
        photoConsent: photoConsent === 'yes',
        siblingDiscount,
        promoCode: promoApplied?.code,
        slug,
        earlyDropoff: extras.early,
        latePickup: extras.late,
      })

      if (!res.ok) {
        setError(res.error || 'Something went wrong')
        return
      }

      if (res.data.free) {
        setBooked(true)
        return
      }

      if (typeof res.data.url === 'string') {
        window.location.href = res.data.url
      }
    } finally {
      setLoading(false)
    }
  }

  // Success state
  if (booked) {
    const { googleUrl, icsUrl } = getCalendarLinks(camp)
    return (
      <div className="rounded-2xl border border-green-500/30 bg-green-500/10 p-8 text-center space-y-4">
        <div className="text-4xl">&#9989;</div>
        <h3 className="text-xl font-bold text-white">Booking Confirmed!</h3>
        <p className="text-white/70 text-sm">
          {childName ? `${childName} is` : 'Your child is'} booked in for <strong className="text-white">{camp.name}</strong>.
          A confirmation email will be sent shortly.
        </p>
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
          <a
            href={googleUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="px-5 py-2.5 rounded-full text-sm font-medium border border-white/20 text-white/80 hover:text-white hover:border-white/40 transition-colors"
          >
            Add to Google Calendar
          </a>
          <a
            href={icsUrl}
            download={`${camp.name}.ics`}
            className="px-5 py-2.5 rounded-full text-sm font-medium border border-white/20 text-white/80 hover:text-white hover:border-white/40 transition-colors"
          >
            Download .ics File
          </a>
        </div>
      </div>
    )
  }

  const inputCls = 'w-full bg-[#1a1a1a] border border-white/10 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:ring-2 focus:ring-white/20 placeholder:text-white/30'

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Pricing banner */}
      <div className="rounded-xl border border-white/10 bg-white/5 p-5">
        {/* Price on the left, spots on the right. Both must be able to hold
            their own line: at laptop widths the sidebar is narrow enough that
            "12 spots left" was breaking over three lines and interleaving with
            the early-bird deadline beside it, so the block read as
            "Early bird price ends 20 Sept left / 2026". First thing a parent
            sees before paying. */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            {isEarlyBird ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-2xl font-bold text-white">
                    &pound;{Number(camp.early_bird_price).toFixed(0)}
                  </span>
                  <span className="text-sm text-white/40 line-through">
                    &pound;{Number(camp.price).toFixed(0)}
                  </span>
                  <span className="shrink-0 whitespace-nowrap px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-500/20 text-amber-400">
                    Early Bird
                  </span>
                </div>
                <p className="text-xs text-white/40 mt-1">
                  Early bird price ends {new Date(camp.early_bird_deadline + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                </p>
              </>
            ) : (
              <span className="text-2xl font-bold text-white">
                {finalPrice > 0 ? <>&#163;{finalPrice.toFixed(0)}</> : 'Free'}
              </span>
            )}
          </div>
          {spotsLeft !== null && (
            <div className={`shrink-0 whitespace-nowrap text-sm font-semibold ${spotsLeft <= 5 ? 'text-red-400' : 'text-white/60'}`}>
              {spotsLeft} spot{spotsLeft !== 1 ? 's' : ''} left
            </div>
          )}
        </div>

        {siblingDiscount && camp.sibling_discount_enabled && (
          <div className="mt-2 text-xs text-green-400">
            Sibling discount applied: {camp.sibling_discount_percent}% off &mdash; &pound;{currentPrice.toFixed(2)}
          </div>
        )}
      </div>

      {isFull && (
        <CampWaitlistForm campId={camp.id} primaryColor={primaryColor} defaultName={loggedInParent?.name || ''} defaultEmail={loggedInParent?.email || ''} />
      )}

      {/* Returning parent? Offer sign-in to reuse their details + child. */}
      {!loggedInParent && signInUrl && (
        <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] px-4 py-3 text-sm text-white/60">
          Already registered with this academy?{' '}
          <a href={signInUrl} className="font-semibold underline hover:text-white" style={{ color: primaryColor }}>
            Sign in
          </a>{' '}
          to book with your child&apos;s saved details.
        </div>
      )}
      {loggedInParent && (
        <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] px-4 py-3 text-sm text-white/60">
          Signed in as <span className="text-white font-medium">{loggedInParent.name || loggedInParent.email}</span>.
        </div>
      )}

      {/* Parent details */}
      <fieldset disabled={isFull} className="space-y-4">
        <h4 className="text-sm font-semibold text-white/60 uppercase tracking-wider">Parent / Guardian</h4>
        <input
          type="text"
          placeholder="Full name *"
          value={parentName}
          onChange={(e) => setParentName(e.target.value)}
          required
          className={inputCls}
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <input
            type="email"
            placeholder="Email address *"
            value={parentEmail}
            onChange={(e) => setParentEmail(e.target.value)}
            required
            className={inputCls}
          />
          <input
            type="tel"
            placeholder="Phone number *"
            value={parentPhone}
            onChange={(e) => setParentPhone(e.target.value)}
            required
            autoComplete="tel"
            inputMode="tel"
            data-testid="camp-phone"
            className={inputCls}
          />
          {/* A second adult the academy can ring. See src/lib/camp-backup-contact.ts. */}
          <input
            type="text"
            placeholder="Backup contact name * (a second adult)"
            value={backupName}
            onChange={(e) => setBackupName(e.target.value)}
            required
            maxLength={80}
            autoComplete="off"
            data-testid="camp-backup-name"
            className={inputCls}
          />
          <input
            type="tel"
            placeholder="Backup contact phone * (not your own)"
            value={backupPhone}
            onChange={(e) => setBackupPhone(e.target.value)}
            required
            maxLength={30}
            autoComplete="off"
            inputMode="tel"
            data-testid="camp-backup-phone"
            className={inputCls}
          />
        </div>
      </fieldset>

      {/* Child details */}
      <fieldset disabled={isFull} className="space-y-4">
        <h4 className="text-sm font-semibold text-white/60 uppercase tracking-wider">Child Details</h4>

        {/* Signed-in parents with saved children can pick one instead of retyping */}
        {existingChildren.length > 0 && (
          <div>
            <label className="block text-[11px] text-white/40 mb-1">Select a child</label>
            <select
              value={selectedChildId}
              onChange={(e) => handleSelectChild(e.target.value)}
              className={`${inputCls} appearance-none`}
            >
              <option value="">＋ Add a new child</option>
              {existingChildren.map((k) => (
                <option key={k.id} value={k.id}>{`${k.firstName} ${k.lastName}`.trim()}</option>
              ))}
            </select>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <input
            type="text"
            placeholder="Child's name *"
            value={childName}
            onChange={(e) => setChildName(e.target.value)}
            required
            readOnly={!!selectedChildId}
            className={`${inputCls}${selectedChildId ? ' opacity-70' : ''}`}
          />
          <div>
            <label htmlFor="camp-dob" className="block text-[11px] text-white/40 mb-1">Date of birth *</label>
            <input
              id="camp-dob"
              type="date"
              value={childDob}
              onChange={(e) => setChildDob(e.target.value)}
              max={new Date().toISOString().split('T')[0]}
              required
              readOnly={dobLocked}
              data-testid="camp-dob"
              className={`${inputCls} [color-scheme:dark]${dobLocked ? ' opacity-70' : ''}`}
            />
          </div>
        </div>

        {camp.collect_medical_info && (
          <div>
            <label htmlFor="camp-medical" className="block text-xs text-white/40 mb-1">Medical / Allergy Information *</label>
            <textarea
              id="camp-medical"
              placeholder="Please list any allergies, medical conditions, or medications..."
              value={medicalNone ? '' : medicalInfo}
              onChange={(e) => setMedicalInfo(e.target.value)}
              disabled={medicalNone}
              rows={3}
              data-testid="camp-medical"
              className={`${inputCls}${medicalNone ? ' opacity-50' : ''}`}
            />
            <label className="mt-2 flex cursor-pointer items-center gap-2 text-sm text-white/70">
              <input type="checkbox" checked={medicalNone} onChange={(e) => setMedicalNone(e.target.checked)} data-testid="camp-medical-none" className="h-4 w-4" />
              {NOTHING_TO_REPORT}
            </label>
          </div>
        )}
      </fieldset>

      {/* Sibling discount */}
      {camp.sibling_discount_enabled && (
        <label className="flex items-center gap-3 cursor-pointer">
          <input
            type="checkbox"
            checked={siblingDiscount}
            onChange={(e) => setSiblingDiscount(e.target.checked)}
            className="rounded border-white/20 bg-[#1a1a1a]"
          />
          <span className="text-sm text-white/70">
            I have another child already booked on this camp (sibling discount: {camp.sibling_discount_percent}% off)
          </span>
        </label>
      )}

      {/* Early drop-off / stay later (only when the academy offers them) */}
      <CampExtrasPicker camp={camp} dayCount={extrasDayCount} value={extras} onChange={setExtras} primaryColor={primaryColor} />

      {/* Promo code */}
      <div>
        {!promoApplied ? (
          <div className="flex gap-2">
            <input
              type="text"
              value={promoInput}
              onChange={(e) => { setPromoInput(e.target.value.toUpperCase()); setPromoMsg('') }}
              placeholder="Promo code"
              className="flex-1 rounded-xl bg-[#1a1a1a] border border-white/20 px-4 py-3 text-sm text-white uppercase placeholder:normal-case placeholder:text-white/40"
            />
            <button
              type="button"
              onClick={applyPromo}
              disabled={promoChecking || !promoInput.trim()}
              className="px-4 py-3 rounded-xl text-sm font-semibold border border-white/20 text-white/80 hover:text-white disabled:opacity-40"
            >
              {promoChecking ? '…' : 'Apply'}
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between rounded-xl bg-green-500/10 border border-green-500/20 px-4 py-3 text-sm text-green-400">
            <span>Code {promoApplied.code} applied</span>
            <button
              type="button"
              onClick={() => { setPromoApplied(null); setPromoInput('') }}
              className="text-green-400/70 hover:text-green-400 underline"
            >
              Remove
            </button>
          </div>
        )}
        {promoMsg && <p className="mt-2 text-sm text-red-400">{promoMsg}</p>}
      </div>

      {/* Photo & video consent (migration 111). Two buttons rather than a
          tick, matching the class booking form: an unticked box is ambiguous
          between "no" and "didn't notice". Required — the parent must answer. */}
      <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-3.5">
        <p className="text-xs text-white/70 font-medium mb-1">Photos &amp; video</p>
        <p className="text-[11.5px] text-white/40 leading-relaxed mb-2.5">
          The academy sometimes photographs or films camp sessions for social media and their website. Are you happy for {childName.trim() || 'your child'} to appear? You can change this at any time by contacting the academy.
        </p>
        <div className="flex gap-2">
          {([['yes', 'Yes, that\u2019s fine'], ['no', 'No, please don\u2019t']] as const).map(([v, label]) => (
            <button
              key={v}
              type="button"
              onClick={() => setPhotoConsent(v)}
              data-testid={`photo-consent-${v}`}
              className={`flex-1 py-2 rounded-lg text-xs font-semibold transition-all border ${
                photoConsent === v
                  ? 'border-transparent text-[#0a0a0a]'
                  : 'border-white/[0.12] text-white/60 hover:text-white hover:border-white/25'
              }`}
              style={photoConsent === v ? { backgroundColor: primaryColor } : undefined}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Consent */}
      {camp.require_consent && (
        <label className="flex items-start gap-3 cursor-pointer">
          <input
            type="checkbox"
            checked={consentGiven}
            onChange={(e) => setConsentGiven(e.target.checked)}
            className="rounded border-white/20 bg-[#1a1a1a] mt-0.5"
          />
          <span className="text-sm text-white/70">
            I consent to my child participating in this camp. I confirm the medical information provided
            is accurate, and I&apos;ve read and agree to{' '}
            <Link href={`/book/${slug}/terms`} target="_blank" className="underline hover:text-white" style={{ color: primaryColor }}>
              the Terms &amp; Conditions
            </Link>
            . *
          </span>
        </label>
      )}

      {error && (
        <div className="rounded-xl bg-red-500/10 border border-red-500/20 p-3 text-sm text-red-400">
          {error}
        </div>
      )}

      <button
        type="submit"
        disabled={loading || isFull || !parentName || !parentEmail || !childName || !photoConsent}
        className="w-full py-4 rounded-xl text-base font-bold transition-all hover:scale-[1.02] disabled:opacity-50 disabled:hover:scale-100"
        style={{ backgroundColor: primaryColor, color: '#0a0a0a' }}
      >
        {loading ? 'Processing...' : isFull ? 'Camp Full' : `Book Camp${totalPrice > 0 ? ` \u2014 \u00A3${(extras.early || extras.late) && totalPrice % 1 !== 0 ? totalPrice.toFixed(2) : totalPrice.toFixed(0)}` : ''}`}
      </button>
    </form>
  )
}
