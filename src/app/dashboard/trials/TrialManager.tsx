'use client'

import { paidTrialPence } from '@/lib/trial-booking'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
// Phase 2.4 — reuse the SAME derive layer as Enrolments / Parents / Players.
// No re-implementation; trial-derive is the source of truth.
import {
  deriveTrialStageFromBooking,
  needsFollowUp,
  STAGE_LABEL,
  type TrialStage,
} from '@/lib/trial-derive'
// Phase 2.4 step 5 — DB-only admin actions for the follow-up cohort.
import TrialJoinActions from './TrialJoinActions'
import MoveTrial, { type MoveClass } from './MoveTrial'
import TrialNeedsYou from './TrialNeedsYou'
import { trialJoinPath } from '@/lib/trial-join'
// Sprint 6 — per-row WhatsApp deep-link.
import WhatsAppButton from '@/components/WhatsAppButton'
import { WA_TEMPLATES } from '@/lib/whatsapp'

interface Trial {
  id: string
  parentName: string
  parentEmail: string
  parentPhone: string | null
  /** When the academy last emailed this family their joining link (audit_log). */
  joinLinkSentAt?: string | null
  childName: string
  childAge: number | null
  groupName: string | null
  groupId?: string | null
  preferredDate: string | null
  notes: string | null
  status: string
  createdAt: string
  // Phase 2.4 — added so the client can derive stale_followup from the
  // same fields the loader uses on the server. null when never updated.
  updatedAt?: string | null
  reminder48h: boolean
  reminder24h: boolean
  reminder2h: boolean
  followupSent: boolean
  converted: boolean
}

// Status pill: label, text colour, background and dot (Dec 2026 premium look).
type Pill = { label: string; pill: string; dot: string }
const STATUS_CONFIG: Record<string, Pill> = {
  pending: { label: 'Waiting to confirm', pill: 'text-[#e2bc7a] bg-[rgba(216,169,90,0.13)]', dot: 'bg-[#e2bc7a]' },
  confirmed: { label: 'Confirmed', pill: 'text-[#8fd9ea] bg-[rgba(78,205,230,0.12)]', dot: 'bg-[#8fd9ea]' },
  attended: { label: 'Came · not joined', pill: 'text-[#c4b5fd] bg-[rgba(167,139,250,0.13)]', dot: 'bg-[#c4b5fd]' },
  no_show: { label: 'Did not come', pill: 'text-[#f3a29d] bg-[rgba(224,115,109,0.13)]', dot: 'bg-[#f3a29d]' },
  cancelled: { label: 'Cancelled', pill: 'text-[#a9b6ca] bg-white/[0.05]', dot: 'bg-[#8c9ab0]' },
}
const JOINED_PILL: Pill = { label: 'Joined', pill: 'text-[#7fd4ab] bg-[rgba(103,199,154,0.13)]', dot: 'bg-[#7fd4ab]' }
const pillFor = (t: { status: string; converted: boolean }): Pill => (t.converted ? JOINED_PILL : STATUS_CONFIG[t.status] || STATUS_CONFIG.pending)

function StatusPill({ t }: { t: { status: string; converted: boolean } }) {
  const p = pillFor(t)
  return (
    <span className={`inline-flex items-center gap-[7px] whitespace-nowrap rounded-full px-2.5 py-[5px] text-xs font-semibold ${p.pill}`}>
      <span className={`h-[7px] w-[7px] shrink-0 rounded-full ${p.dot}`} />{p.label}
    </span>
  )
}

// The date tile on each trial: weekday, day, month. "Any" when the family left the date open.
function DateTile({ iso }: { iso: string | null }) {
  const d = iso ? new Date(iso.slice(0, 10) + 'T00:00:00Z') : null
  const ok = d && !isNaN(d.getTime())
  return (
    <div className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-xl bg-[#142236]" aria-label={ok ? d!.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }) : 'Any date'}>
      {ok ? (
        <>
          <span className="text-[10.5px] font-bold uppercase leading-none tracking-[0.08em] text-[#8c9ab0]">{d!.toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' })}</span>
          <span className="font-display mt-0.5 text-[20px] font-extrabold leading-none tabular-nums text-white">{d!.getUTCDate()}</span>
          <span className="mt-0.5 text-[10px] font-semibold leading-none text-[#8c9ab0]">{d!.toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' })}</span>
        </>
      ) : (
        <span className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#8c9ab0]">Any</span>
      )}
    </div>
  )
}

function getReminderBadge(t: Trial, stage: TrialStage): { label: string; color: string } | null {
  // Phase 2.4 — Trial-derive stages take priority for the action-cued cohorts.
  // Stale and awaiting follow-ups are the ones the academy owner needs to
  // see first; they override "Followed up" / reminder chips below.
  if (stage === 'stale_followup')    return { label: STAGE_LABEL.stale_followup,    color: 'text-rose-300 bg-rose-500/15 border border-rose-500/30' }
  if (stage === 'awaiting_followup') return { label: STAGE_LABEL.awaiting_followup, color: 'text-amber-300 bg-amber-500/15 border border-amber-500/30' }
  if (t.converted) return { label: 'Joined', color: 'text-[#4ecde6] bg-[#4ecde6]/10' }
  if (t.followupSent) return { label: 'Followed up', color: 'text-amber-400 bg-amber-500/10' }
  if (t.reminder2h) return { label: '2h sent', color: 'text-emerald-400 bg-emerald-500/10' }
  if (t.reminder24h) return { label: '24h sent', color: 'text-blue-400 bg-blue-500/10' }
  if (t.reminder48h) return { label: '48h sent', color: 'text-indigo-400 bg-indigo-500/10' }
  return null
}

// Map a Trial row (the client shape used by this component) to the input
// shape expected by `deriveTrialStageFromBooking`. Pure helper kept local
// so the derive layer stays I/O-free.
function trialToBookingInput(t: Trial) {
  return {
    id: t.id,
    status: t.status,
    preferred_date: t.preferredDate,
    followup_sent: t.followupSent,
    converted: t.converted,
    updated_at: t.updatedAt ?? null,
  }
}

export default function TrialManager({
  trials,
  academyName = 'the academy',
  academySlug = '',
  classes = [],
}: {
  trials: Trial[]
  academyName?: string
  academySlug?: string
  classes?: MoveClass[]
}) {
  const router = useRouter()
  const [filter, setFilter] = useState<string>('all')
  // Trial Conversion 1A — Phase 4: track which row just had its signup link
  // copied so we can show a transient "Copied!" pill on that row only.
  const [copiedTrialId, setCopiedTrialId] = useState<string | null>(null)
  const baseUrl = typeof window !== 'undefined' ? window.location.origin : ''

  async function copySignupLink(trial: Trial) {
    if (!academySlug) return
    const personalisedUrl = `${baseUrl}${trialJoinPath(academySlug, trial.id)}`
    try {
      await navigator.clipboard.writeText(personalisedUrl)
      setCopiedTrialId(trial.id)
      setTimeout(() => setCopiedTrialId(null), 2000)
    } catch {
      // Last-ditch fallback for clipboard-blocked contexts: open a prompt
      window.prompt('Copy this joining link:', personalisedUrl)
    }
  }
  const [loading, setLoading] = useState<string | null>(null)

  // Phase 2.4 — derive each trial's stage ONCE for the whole component. The
  // `followup` tab filters by needsFollowUp(stage); the funnel column reads
  // the same map so the chip + tab agree.
  const stageById = new Map<string, TrialStage>()
  for (const t of trials) {
    stageById.set(t.id, deriveTrialStageFromBooking(trialToBookingInput(t)))
  }

  // Filter rules:
  //   filter='followup'  → trials where stage is awaiting_followup OR stale_followup
  //   filter='<status>'  → existing literal-status match (pending, confirmed, attended)
  //   filter='all'       → no filter
  const filtered = filter === 'all'
    ? trials
    : filter === 'followup'
      ? trials.filter(t => needsFollowUp(stageById.get(t.id) ?? 'upcoming'))
      // 'notjoined' — came along but not joined yet (opened from the Needs you card).
      : filter === 'notjoined'
        ? trials.filter(t => t.status === 'attended' && !t.converted)
        : trials.filter(t => t.status === filter)

  const followupCount = trials.filter(t => needsFollowUp(stageById.get(t.id) ?? 'upcoming')).length

  async function updateStatus(id: string, status: string) {
    setLoading(id)
    try {
      // P1 Trial Funnel Reliability — server-side endpoint with proper
      // org auth + service-role write. The previous client-side anon
      // .update() call was silently no-op'd by RLS (HTTP 204, no error
      // surfaced), making the button appear dead.
      const res = await fetch(`/api/admin/trials/${id}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      })
      const json = await res.json().catch(() => ({ ok: false }))
      if (!res.ok || !json.ok) {
        const msg = (json && json.error) || `Could not update trial (HTTP ${res.status})`
        // Surface the failure instead of silently no-op'ing.
        if (typeof window !== 'undefined') {
          window.alert(msg)
        }
        setLoading(null)
        return
      }
      // P1.3 — fire trial-confirmed email to the parent.  Fire-and-forget;
      // flag-gated server-side by TRIAL_CONFIRMED_EMAIL_ENABLED.  Server
      // also guards idempotency (60s window on confirmed_at — set by the
      // /api/admin/trials/[id]/status route above) so a double-click or
      // browser retry doesn't double-send.  The status POST above is the
      // source of truth — if this fetch fails, the trial is still
      // confirmed in the DB.
      if (status === 'confirmed') {
        fetch('/api/email/trial-confirmed', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ trialId: id }),
        }).catch(() => {})
      }
      router.refresh()
    } finally {
      setLoading(null)
    }
  }

  const tabs = [
    { key: 'all', label: 'All' },
    { key: 'pending', label: 'Pending' },
    { key: 'confirmed', label: 'Confirmed' },
    { key: 'attended', label: 'Attended' },
    // Phase 2.4 — needs-follow-up cohort. Surfaced inline so the academy
    // owner can switch to it without leaving the page. Read-only — uses
    // the existing per-row "Cancel"/"Attended"/"No Show" actions only.
    { key: 'followup', label: `Follow-up due${followupCount > 0 ? ` (${followupCount})` : ''}` },
    // Opened from the Needs you card; only shown while chosen.
    ...(filter === 'notjoined' ? [{ key: 'notjoined', label: 'Came, not joined' }] : []),
    ...(filter === 'no_show' ? [{ key: 'no_show', label: 'Did not come' }] : []),
  ]
  const filterLabel = tabs.find((x) => x.key === filter)?.label ?? filter

  // Needs you → show that group of trials in the list and bring the list into view.
  function showFilter(key: string) {
    setFilter(key)
    if (typeof document !== 'undefined') document.getElementById('trial-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  // The buttons for one trial. Shared by the list (wide screens) and the cards (phones),
  // so a phone gets every action the list has.
  // One cyan primary for the step that matters (Confirm; the joining link), quiet #142236 for the rest.
  const CARD_PRIMARY = 'order-first w-full rounded-xl bg-[#4ecde6] px-4 py-3 text-sm font-bold text-[#04141a] transition-colors hover:bg-[#8fe3f2] disabled:opacity-50'
  const CARD_SECOND = 'flex-1 whitespace-nowrap rounded-xl bg-[#142236] px-3 py-2.5 text-sm font-semibold text-[#f2f5fb] transition-colors hover:bg-[#1b2b44] disabled:opacity-50'
  const ROW_PRIMARY = 'inline-flex h-[34px] items-center whitespace-nowrap rounded-[9px] bg-[#4ecde6] px-3.5 text-[13px] font-semibold text-[#04141a] transition-colors hover:bg-[#8fe3f2] disabled:opacity-50'
  const ROW_QUIET = 'inline-flex h-[34px] items-center whitespace-nowrap rounded-[9px] bg-[#142236] px-3.5 text-[13px] font-medium text-[#f2f5fb] transition-colors hover:bg-[#1b2b44] disabled:opacity-50'
  const rowActions = (t: Trial, card = false) => {
    return (
      <>
                          {/* Sprint 6 — WhatsApp deep-link. Chooses the right
                              pre-filled template based on funnel stage: a chase
                              for pending/confirmed trials, a follow-up nudge
                              for already-attended trials. */}
                          {!card && <WhatsAppButton
                            phone={t.parentPhone}
                            message={
                              t.status === 'attended'
                                ? WA_TEMPLATES.trialFollowUp({
                                    parentName: t.parentName,
                                    academyName,
                                    childName: t.childName,
                                  }) + (academySlug ? ` You can join here: ${baseUrl}${trialJoinPath(academySlug, t.id)}` : '')
                                : WA_TEMPLATES.trialChase({
                                    parentName: t.parentName,
                                    academyName,
                                    childName: t.childName,
                                  })
                            }
                            iconOnly
                            testId="trial-row-whatsapp"
                            className="!h-[34px] !w-[34px] shrink-0 !justify-center !rounded-[9px] !border-0 !bg-[#142236] !p-0 !text-[#4ecde6] hover:!bg-[#1b2b44]"
                          />}
                          {/* Trial Conversion 1A — Phase 4: per-row copyable
                              personalised signup link. Includes ?trial=<id> +
                              ?email=<encoded> so the booking page can write
                              an attribution row for webhook primary-match. */}
                          {/* On a card the joining link is only offered once the trial has happened. */}
                          {academySlug && !t.converted && (!card || t.status === 'attended') && (
                            <button
                              onClick={() => copySignupLink(t)}
                              className={card ? CARD_SECOND : ROW_QUIET}
                              title="Copy this family's joining link, to send by text"
                            >
                              {copiedTrialId === t.id ? 'Copied' : card ? 'Copy joining link' : 'Copy link'}
                            </button>
                          )}
                          {t.status === 'pending' && (
                            <button
                              data-testid="trial-confirm"
                              onClick={() => updateStatus(t.id, 'confirmed')}
                              disabled={loading === t.id}
                              className={card ? CARD_PRIMARY : `${ROW_PRIMARY} order-first`}
                            >
                              {card ? 'Confirm trial' : 'Confirm'}
                            </button>
                          )}
                          {t.status === 'confirmed' && (
                            <>
                              <button
                                onClick={() => updateStatus(t.id, 'attended')}
                                disabled={loading === t.id}
                                className={card ? CARD_PRIMARY : `${ROW_QUIET} order-first`}
                              >
                                They came
                              </button>
                              <button
                                onClick={() => updateStatus(t.id, 'no_show')}
                                disabled={loading === t.id}
                                className={card ? CARD_SECOND : ROW_QUIET}
                              >
                                Did not come
                              </button>
                            </>
                          )}
                          {/* Move to another date or class (28 Oct 2026): a paid trial keeps its payment. */}
                          {['pending', 'confirmed', 'cancelled', 'no_show'].includes(t.status) && !t.converted && (
                            <MoveTrial trialId={t.id} childName={t.childName} groupId={t.groupId ?? null} classes={classes} card={card} />
                          )}
                          {['pending', 'confirmed'].includes(t.status) && (
                            <button
                              onClick={() => updateStatus(t.id, 'cancelled')}
                              disabled={loading === t.id}
                              className={card ? CARD_SECOND : `${ROW_QUIET} !bg-transparent text-[#8c9ab0] hover:!text-[#f3a29d]`}
                            >
                              {card ? 'Cancel trial' : 'Cancel'}
                            </button>
                          )}
                          {/* Phase 2.4 step 5 — Convert / Extend / Mark lost.
                              Only shown for the needsFollowUp() cohort so the
                              existing pending/confirmed action cluster stays
                              uncluttered for those rows. */}
                          {/* Every trial that has happened and has not joined keeps these, whatever
                              follow-up emails have gone out. (They used to vanish for a week once
                              the automatic follow-up was sent.) */}
                          {t.status === 'attended' && !t.converted && (
                            <TrialJoinActions card={card} id={t.id} childName={t.childName} hasEmail={!!t.parentEmail} sentAt={t.joinLinkSentAt ?? null} />
                          )}
      </>
    )
  }

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px] xl:items-start">
      <section
        id="trial-list"
        className="min-w-0 scroll-mt-4 md:rounded-[18px] md:border md:border-white/[0.06] md:bg-[#0f1a2b] md:px-6 md:pb-2.5 md:pt-1.5 md:shadow-[0_18px_40px_rgba(0,0,0,0.32)]"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 md:pt-4">
          <h2 className="font-display text-[18px] font-extrabold tracking-[-0.02em]">Upcoming and recent</h2>
          {/* Filter tabs */}
          <div className="flex max-w-full gap-1 overflow-x-auto rounded-[10px] border border-white/[0.06] bg-[#0b1424] p-1 [scrollbar-width:none]" data-testid="trial-tabs">
            {tabs.map(tab => (
              <button
                key={tab.key}
                onClick={() => setFilter(tab.key)}
                className={`h-7 shrink-0 whitespace-nowrap rounded-[7px] px-3 text-[12.5px] transition-colors ${
                  filter === tab.key ? 'bg-[#4ecde6] font-semibold text-[#04141a]' : 'text-[#c4cfdf] hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-[18px] border border-white/[0.06] bg-[#0f1a2b] p-12 text-center md:mb-3 md:border-0 md:bg-transparent md:p-10">
            <p className="text-[#8c9ab0]">No trial bookings {filter !== 'all' ? `in “${filterLabel}”` : 'yet'}</p>
          </div>
        ) : (
          <>
          {/* Phones: one card per trial. The table hid the class and the date below 768px and
              pushed its buttons off the right-hand edge, so on a phone a trial was a name and
              a status with nothing to press (reported Oct 2026). */}
          <ul className="space-y-4 md:hidden" data-testid="trial-cards">
            {filtered.map((t) => {
              const stage = stageById.get(t.id) ?? 'upcoming'
              const badge = getReminderBadge(t, stage)
              const paid = paidTrialPence(t.notes)
              // One line that tells the academy what to do next with this trial.
              const next = t.converted ? null
                : t.status === 'pending' ? 'New booking. Confirm it so the parent knows to come.'
                : t.status === 'confirmed' ? 'After the session, say whether they came.'
                : t.status === 'attended' ? (t.joinLinkSentAt ? 'Joining link sent. Waiting for them to pay.' : 'They came. Invite them to join.')
                : null
              return (
                <li key={t.id} className="rounded-[20px] border border-white/[0.06] bg-[#0f1a2b] p-4 shadow-[0_18px_40px_rgba(0,0,0,0.32)]" data-testid="trial-card">
                  <div className="flex items-start gap-3.5">
                    <DateTile iso={t.preferredDate} />
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 break-words text-[15px] font-semibold leading-snug text-white">
                        {t.childName}{t.childAge ? <span className="text-[13px] font-medium text-[#8c9ab0]"> · Age {t.childAge}</span> : null}
                      </p>
                      <p className="mt-0.5 truncate text-[12.5px] text-[#8c9ab0]">{t.groupName || 'Any class'}</p>
                      <div className="mt-2"><StatusPill t={t} /></div>
                    </div>
                  </div>

                  <div className="mt-3.5 flex items-center gap-3 rounded-xl bg-[#142236] px-3 py-2.5">
                    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-[#8c9ab0]" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden><circle cx="12" cy="8" r="3.5" /><path d="M5 20c.8-3.6 3.5-5.5 7-5.5s6.2 1.9 7 5.5" /></svg>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-[#f2f5fb]">{t.parentName}</p>
                      {t.parentPhone && <p className="text-xs tabular-nums text-[#8c9ab0]">{t.parentPhone}</p>}
                    </div>
                    {t.parentPhone && (
                      <a href={`tel:${t.parentPhone.replace(/\s+/g, '')}`} aria-label={`Call ${t.parentName}`} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#0f1a2b] text-[#4ecde6] transition-colors hover:bg-[#1b2b44]" data-testid="trial-call">
                        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M6.5 3.5h3l1.5 4-2 1.5a11 11 0 0 0 6 6l1.5-2 4 1.5v3a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4.5 5.7a2 2 0 0 1 2-2.2Z" /></svg>
                      </a>
                    )}
                    <WhatsAppButton
                      phone={t.parentPhone}
                      message={(t.status === 'attended' ? WA_TEMPLATES.trialFollowUp : WA_TEMPLATES.trialChase)({ parentName: t.parentName, academyName, childName: t.childName }) + (t.status === 'attended' && academySlug ? ` You can join here: ${baseUrl}${trialJoinPath(academySlug, t.id)}` : '')}
                      iconOnly
                      testId="trial-card-whatsapp"
                      className="!h-10 !w-10 shrink-0 !justify-center !rounded-full !border-0 !bg-[#0f1a2b] !p-0 !text-[#4ecde6] hover:!bg-[#1b2b44] [&_svg]:!h-[18px] [&_svg]:!w-[18px]"
                    />
                  </div>

                  {(paid != null || (badge && !t.converted)) && (
                    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#a9b6ca]">
                      {paid != null && <span data-testid="trial-paid"><span className="font-semibold tabular-nums text-[#7fd4ab]">Paid £{(paid / 100).toFixed(2)}</span> online</span>}
                      {badge && !t.converted && <span>{badge.label}</span>}
                    </div>
                  )}

                  {next && (
                    <div className="mt-3.5 rounded-xl border border-[#4ecde6]/20 bg-[#4ecde6]/[0.06] px-3.5 py-3" data-testid="trial-next-step">
                      <p className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#4ecde6]">Next step</p>
                      <p className="mt-1 text-sm text-[#f2f5fb]">{next}</p>
                    </div>
                  )}
                  <div className="mt-3.5 flex flex-wrap items-center gap-2" data-testid="trial-card-actions">{rowActions(t, true)}</div>
                </li>
              )
            })}
          </ul>

          {/* Wider screens: one row per trial — date tile, child, status, then the buttons. */}
          <ul className="hidden @container md:block" data-testid="trial-table">
            {filtered.map((t) => {
              const stage = stageById.get(t.id) ?? 'upcoming'
              const badge = getReminderBadge(t, stage)
              const paid = paidTrialPence(t.notes)
              return (
                <li key={t.id} className="grid grid-cols-[56px_minmax(0,1fr)] items-start gap-x-4 gap-y-3 border-t border-white/[0.05] py-[13px] @2xl:grid-cols-[56px_minmax(0,1fr)_auto_minmax(0,260px)] @2xl:items-center">
                  <DateTile iso={t.preferredDate} />
                  <div className="min-w-0 self-center">
                    <p className="truncate text-[15px] font-semibold text-white">
                      {t.childName}{t.childAge ? <span className="text-[13px] font-medium text-[#8c9ab0]"> · Age {t.childAge}</span> : null}
                    </p>
                    <p className="mt-1 truncate text-[12.5px] text-[#8c9ab0]">{t.groupName || 'Any class'} · {t.parentName}</p>
                    <p className="truncate text-[12px] text-[#8c9ab0]/80">{t.parentEmail}</p>
                    {/* When the list is narrow the status sits under the name. */}
                    <div className="mt-2 flex flex-wrap items-center gap-1.5 @2xl:hidden">
                      <StatusPill t={t} />
                      {paid != null && <span className="rounded-full bg-[rgba(103,199,154,0.13)] px-2 py-[3px] text-[11px] font-semibold tabular-nums text-[#7fd4ab]">Paid £{(paid / 100).toFixed(2)}</span>}
                      {badge && !t.converted && <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${badge.color}`}>{badge.label}</span>}
                    </div>
                  </div>
                  <div className="hidden min-w-0 flex-col items-start gap-1.5 @2xl:flex">
                    <StatusPill t={t} />
                    {/* A paid trial's money never showed anywhere an academy looks, so it read as unpaid (Talent FA, Oct 2026). */}
                    {paid != null && (
                      <span data-testid="trial-paid" className="rounded-full bg-[rgba(103,199,154,0.13)] px-2 py-[3px] text-[11px] font-semibold tabular-nums text-[#7fd4ab]">
                        Paid £{(paid / 100).toFixed(2)}
                      </span>
                    )}
                    {badge && !t.converted && (
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${badge.color}`}>{badge.label}</span>
                    )}
                  </div>
                  <div className="col-span-2 flex flex-wrap items-center justify-end gap-2 @2xl:col-span-1">{rowActions(t)}</div>
                </li>
              )
            })}
          </ul>
          </>
        )}
      </section>

      <TrialNeedsYou trials={trials} loadingId={loading} onConfirm={(id) => updateStatus(id, 'confirmed')} onShow={showFilter} />
    </div>
  )
}
