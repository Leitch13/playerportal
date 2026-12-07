'use client'

import { useMemo, useState } from 'react'
import {
  focusRing, inputCls as baseInputCls, pillBase, pillCyan, pillGrey, primaryBtnCls, secondaryBtnCls,
  surfaceCls, surfaceHeadCls, surfaceTitleCls,
} from '../_premium/look'
import { ChatIcon, CheckIcon, CopyIcon, LinkIcon, MailIcon } from '../_premium/icons'

interface Group { id: string; name: string; day: string | null; time: string | null }
interface Plan { id: string; name: string; amount: number }

function StepNum({ n, done }: { n: number; done: boolean }) {
  return (
    <span
      className={`relative z-[1] flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums ${
        done ? 'bg-[#4ecde6] text-[#04141a]' : 'border border-[#4ecde6]/35 bg-[#0f1a2b] text-[#4ecde6]'
      }`}
    >
      {done ? <CheckIcon className="h-3.5 w-3.5" strokeWidth={2.5} /> : n}
    </span>
  )
}

/**
 * Migrate Member — single-family signup-link generator.
 *
 * Finish-pass changes (no workflow redesign, presentation only):
 *   • Clearer visual hierarchy — labeled steps + section dividers.
 *   • Live review summary card appears as soon as plan + date are picked.
 *   • Days-until-first-charge indicator next to the date input.
 *   • Three send paths: Copy, WhatsApp (wa.me prefilled), Email (mailto: prefilled).
 *   • Pre-written message templates the admin can copy without writing them.
 *   • Reassurance copy: if the parent already has an account they sign in;
 *     warn against forwarding the link to more than one family.
 */
export default function MigrateMemberForm({
  slug,
  academyName,
  groups,
  plans,
}: {
  slug: string
  academyName: string
  groups: Group[]
  plans: Plan[]
}) {
  const [planId, setPlanId] = useState('')
  const [classId, setClassId] = useState('')
  const [billedFrom, setBilledFrom] = useState('')
  const [copied, setCopied] = useState(false)

  // Default the date to the 1st of next month — the most common
  // "their term runs out" point.
  const defaultDate = useMemo(() => {
    const d = new Date()
    return new Date(d.getFullYear(), d.getMonth() + 1, 1).toISOString().split('T')[0]
  }, [])

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://www.theplayerportal.net'
  const effectiveDate = billedFrom || defaultDate

  const selectedPlan = useMemo(() => plans.find((p) => p.id === planId) || null, [plans, planId])
  const selectedClass = useMemo(() => groups.find((g) => g.id === classId) || null, [groups, classId])

  const link = useMemo(() => {
    if (!slug || !planId) return ''
    const params = new URLSearchParams({ org: slug, plan: planId, billedFrom: effectiveDate })
    if (classId) params.set('class', classId)
    return `${origin}/auth/signup?${params.toString()}`
  }, [slug, planId, classId, effectiveDate, origin])

  // Anti-tamper cap mirrors the server (100 days). Warn the admin if they
  // exceed it; the server-side check at /api/stripe/subscribe will reject
  // the parent's submission anyway, but failing fast in the UI is kinder.
  const daysUntilCharge = useMemo(() => {
    const ms = new Date(effectiveDate).getTime() - Date.now()
    return Math.round(ms / 86400000)
  }, [effectiveDate])
  const tooFarOut = daysUntilCharge > 100

  // Human date for review summary + message templates.
  const humanDate = useMemo(() => {
    try {
      return new Date(effectiveDate + 'T00:00:00').toLocaleDateString('en-GB', {
        day: 'numeric', month: 'long', year: 'numeric',
      })
    } catch {
      return effectiveDate
    }
  }, [effectiveDate])

  // Pre-written message templates the admin can send without writing them.
  // Kept short, friendly, and informative (price + first-charge date).
  const messageBody = useMemo(() => {
    if (!selectedPlan) return ''
    return (
      `Hi! We've upgraded to Player Portal for class management and payments at ${academyName}.\n\n` +
      `Tap this link to set up your child's account — it'll take 2 minutes. Add your card to be charged automatically each month (£0 today, first charge ${humanDate}):\n\n` +
      `${link}\n\n` +
      `Same classes, same coaches, same monthly price (£${selectedPlan.amount.toFixed(2)}/mo). Reply here if anything's unclear.`
    )
  }, [link, selectedPlan, humanDate, academyName])

  const emailSubject = useMemo(
    () => selectedPlan ? `${academyName}: confirm your subscription (takes 2 minutes)` : '',
    [academyName, selectedPlan],
  )

  async function copyLink() {
    if (!link) return
    await navigator.clipboard.writeText(link)
    setCopied(true)
    setTimeout(() => setCopied(false), 2500)
  }

  async function copyTemplate() {
    if (!messageBody) return
    await navigator.clipboard.writeText(messageBody)
    setCopied(true)
    setTimeout(() => setCopied(false), 2500)
  }

  const labelCls = 'block text-[13px] font-semibold text-white'
  const inputCls = `${baseInputCls} h-11 py-0`

  return (
    <div className="grid max-w-6xl grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-6">
      {/* Form card */}
      <section className={`${surfaceCls} overflow-hidden`}>
        <div className={surfaceHeadCls}>
          <h2 className={surfaceTitleCls}>Set up the link</h2>
        </div>
        <ol className="relative space-y-7 px-5 py-6 sm:px-6">
          <span className="pointer-events-none absolute bottom-10 left-[33px] top-10 w-px bg-white/[0.07] sm:left-[37px]" aria-hidden />
          {/* Step 1 — Plan */}
          <li className="flex gap-4">
            <StepNum n={1} done={!!planId} />
            <div className="min-w-0 flex-1">
              <span className={`${labelCls} mb-2 pt-1`}>Plan</span>
              <select
                className={inputCls}
                value={planId}
                onChange={(e) => setPlanId(e.target.value)}
                aria-label="Subscription plan"
              >
                <option value="">Choose the plan they were already paying…</option>
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>{p.name} — £{p.amount.toFixed(2)}/mo</option>
                ))}
              </select>
            </div>
          </li>

          {/* Step 2 — Class (optional) */}
          <li className="flex gap-4">
            <StepNum n={2} done={!!classId} />
            <div className="min-w-0 flex-1">
              <div className="mb-2 flex flex-wrap items-center gap-2 pt-1">
                <span className={labelCls}>Class to auto-enrol them in</span>
                <span className={`${pillBase} ${pillGrey} px-2 text-[10px] uppercase tracking-[0.08em]`}>Optional</span>
              </div>
              <select
                className={inputCls}
                value={classId}
                onChange={(e) => setClassId(e.target.value)}
                aria-label="Class to auto-enrol"
              >
                <option value="">Don&apos;t auto-enrol — they pick later</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}{g.day ? ` — ${g.day}` : ''}{g.time ? ` ${g.time}` : ''}
                  </option>
                ))}
              </select>
              <p className="mt-2 text-[12.5px] leading-relaxed text-[#8c9ab0]">
                If set, the parent goes straight to that class after sign-up. Leave blank if they&apos;ll choose themselves.
              </p>
            </div>
          </li>

          {/* Step 3 — First charge date */}
          <li className="flex gap-4">
            <StepNum n={3} done={!!planId && !tooFarOut} />
            <div className="min-w-0 flex-1">
              <div className="mb-2 flex items-center justify-between gap-3 pt-1">
                <span className={labelCls}>First charge date</span>
                {planId && (
                  <span className={`${pillBase} ${pillCyan} tabular-nums`}>
                    {daysUntilCharge > 0 ? `in ${daysUntilCharge} day${daysUntilCharge === 1 ? '' : 's'}` : 'today'}
                  </span>
                )}
              </div>
              <input
                type="date"
                className={`${inputCls} [color-scheme:dark]`}
                value={billedFrom || defaultDate}
                min={new Date(Date.now() + 86400000).toISOString().split('T')[0]}
                max={new Date(Date.now() + 99 * 86400000).toISOString().split('T')[0]}
                onChange={(e) => setBilledFrom(e.target.value)}
                aria-label="First charge date"
              />
              <p className="mt-2 text-[12.5px] leading-relaxed text-[#8c9ab0]">
                £0 today, full price on this date. Set it to when their current payment runs out.
              </p>
              {tooFarOut && (
                <p className="mt-2 rounded-[10px] border border-[#d8a95a]/25 bg-[#d8a95a]/[0.07] px-3 py-2 text-[12.5px] text-[#e2bc7a]">
                  That&apos;s more than 100 days out — the server will reject it. Pick a closer date.
                </p>
              )}
            </div>
          </li>
        </ol>
      </section>

      <div className="space-y-5 lg:sticky lg:top-20">
        {/* Review summary — appears once plan is picked */}
        {selectedPlan && (
          <section className={`${surfaceCls} overflow-hidden`} data-testid="migrate-member-review">
            <div className={surfaceHeadCls}>
              <h2 className={surfaceTitleCls}>Review</h2>
            </div>
            <div className="px-5 py-5 sm:px-6">
              <dl className="space-y-2.5 text-sm">
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="shrink-0 text-[#8c9ab0]">Plan</dt>
                  <dd className="truncate text-right font-medium text-white">
                    {selectedPlan.name} <span className="font-normal tabular-nums text-[#8c9ab0]">· £{selectedPlan.amount.toFixed(2)}/mo</span>
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="shrink-0 text-[#8c9ab0]">Class</dt>
                  <dd className="truncate text-right font-medium text-white">
                    {selectedClass ? (
                      <>
                        {selectedClass.name}
                        {(selectedClass.day || selectedClass.time) && (
                          <span className="font-normal text-[#8c9ab0]">
                            {' '}· {selectedClass.day}{selectedClass.time ? ' ' + selectedClass.time : ''}
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="italic text-[#6f7f98]">No auto-enrol</span>
                    )}
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="shrink-0 text-[#8c9ab0]">First charge</dt>
                  <dd className="text-right font-medium text-white">
                    {humanDate}{' '}
                    <span className="font-normal tabular-nums text-[#8c9ab0]">
                      ({daysUntilCharge > 0 ? `in ${daysUntilCharge} day${daysUntilCharge === 1 ? '' : 's'}` : 'today'})
                    </span>
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-3 border-t border-white/[0.06] pt-2.5">
                  <dt className="shrink-0 text-[#8c9ab0]">Today</dt>
                  <dd className="text-right font-display text-base font-bold tabular-nums text-[#8fd9b4]">£0.00</dd>
                </div>
              </dl>
              <p className="mt-4 text-[12.5px] leading-relaxed text-[#a9b6ca]">
                When the parent opens the link they create their account (or sign in if they already have one),
                add their card, and are charged <strong className="text-white">£0 today</strong>. Stripe schedules{' '}
                <strong className="text-white">£{selectedPlan.amount.toFixed(2)}</strong> for{' '}
                <strong className="text-white">{humanDate}</strong> and continues monthly after that.
              </p>
            </div>
          </section>
        )}

        {/* Send actions — appears once we have a valid link */}
        {link && !tooFarOut && (
          <section className="overflow-hidden rounded-[18px] border border-[#4ecde6]/35 bg-gradient-to-b from-[#4ecde6]/[0.09] to-[#0f1a2b] shadow-[0_0_0_1px_rgba(78,205,230,0.05),0_18px_40px_-18px_rgba(0,0,0,0.6)]">
            <div className="space-y-4 p-5 sm:p-6">
              <div>
                <p className="mb-2 flex items-center gap-2 text-[13px] font-semibold text-white">
                  <LinkIcon className="h-4 w-4 text-[#4ecde6]" />
                  Shareable link
                </p>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-stretch">
                  <div className="min-w-0 flex-1 break-all rounded-[11px] border border-white/[0.08] bg-[#080e18]/80 px-3 py-2.5 font-mono text-xs leading-relaxed text-[#c4cfdf]">
                    {link}
                  </div>
                  <button onClick={copyLink} className={`${primaryBtnCls} shrink-0 sm:h-auto`}>
                    {copied ? <CheckIcon className="h-4 w-4" strokeWidth={2.5} /> : <CopyIcon className="h-4 w-4" />}
                    {copied ? ' Copied' : 'Copy link'}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(messageBody)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={secondaryBtnCls}
                >
                  <ChatIcon className="h-4 w-4 text-[#8fd9b4]" /> Send via WhatsApp
                </a>
                <a
                  href={`mailto:?subject=${encodeURIComponent(emailSubject)}&body=${encodeURIComponent(messageBody)}`}
                  className={secondaryBtnCls}
                >
                  <MailIcon className="h-4 w-4 text-[#8c9ab0]" /> Send via email
                </a>
              </div>

              {/* Pre-written message — admin can use as-is or tweak */}
              <details className="group rounded-[12px] border border-white/[0.06] bg-[#080e18]/40">
                <summary className={`flex cursor-pointer list-none items-center gap-2 rounded-[12px] px-3.5 py-3 text-[13px] font-semibold text-[#c4cfdf] transition-colors hover:text-white ${focusRing}`}>
                  <svg className="h-3 w-3 transition-transform group-open:rotate-90" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                  </svg>
                  Suggested message
                  <button
                    type="button"
                    onClick={(e) => { e.preventDefault(); copyTemplate() }}
                    className="ml-auto rounded-md px-1.5 py-0.5 text-[12px] font-semibold text-[#4ecde6] hover:text-[#7fdcee]"
                  >
                    {copied ? 'Copied ' : 'Copy text'}
                  </button>
                </summary>
                <div className="px-3.5 pb-3.5">
                  <div className="whitespace-pre-wrap rounded-[10px] border border-white/[0.06] bg-[#080e18]/70 px-3 py-3 font-sans text-xs leading-relaxed text-[#c4cfdf]">
                    {messageBody}
                  </div>
                  <p className="mt-2 text-[11.5px] text-[#6f7f98]">
                    Replace &ldquo;your child&apos;s&rdquo; with the actual child&apos;s name before sending.
                    Edit the rest if it doesn&apos;t sound like you.
                  </p>
                </div>
              </details>

              {/* Reassurance + caveats */}
              <div className="grid grid-cols-1 gap-2.5 border-t border-white/[0.06] pt-4 sm:grid-cols-2">
                <p className="text-[12px] leading-relaxed text-[#8c9ab0]">
                  <strong className="font-semibold text-[#c4cfdf]">Already have an account?</strong> No problem — they&apos;ll
                  sign in and the child + subscription get added to their existing profile.
                </p>
                <p className="text-[12px] leading-relaxed text-[#8c9ab0]">
                  <strong className="font-semibold text-[#c4cfdf]">One family per link.</strong> Send to one parent. Generate a new link for the next family — keeps your billing date specific to them.
                </p>
              </div>
            </div>
          </section>
        )}

        {!planId && (
          <section className="flex flex-col items-center rounded-[18px] border border-dashed border-white/[0.12] bg-white/[0.015] px-6 py-12 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#4ecde6]/25 bg-[#4ecde6]/10 text-[#4ecde6]">
              <LinkIcon className="h-6 w-6" />
            </span>
            <p className="mt-4 font-display text-[15px] font-bold text-white">Your link appears here</p>
            <p className="mt-1 max-w-xs text-sm text-[#8c9ab0]">Pick a plan to generate the shareable link.</p>
          </section>
        )}
      </div>
    </div>
  )
}
