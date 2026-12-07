import Link from 'next/link'
import CancelBookingButton from './CancelBookingButton'
import { relativeLabel, type ScheduleSlot } from '@/lib/schedule-v2'
import { directionsUrl } from '@/lib/parent-greeting'

// The top of the parent Schedule page (premium look, Dec 2026). The next session is shown ONCE,
// in a highlighted panel with Directions; then one list of everything booked. A booking that has a
// session this week carries a small "Today" / "Tomorrow" / "Thu" chip instead of a second "This week" list.
// Same data and the same Cancel button (CancelBookingButton) as src/components/schedule/ScheduleTopV2.tsx.

type Hero = ScheduleSlot & { whenMs: number }

const CARD = 'relative overflow-hidden rounded-3xl border border-[#243652] bg-gradient-to-b from-[#132238] to-[#0d1726] p-5 shadow-[0_18px_40px_-24px_rgba(0,0,0,0.9)]'
const GLOW = <div aria-hidden className="pointer-events-none absolute -right-16 -top-20 h-44 w-44 rounded-full bg-[#4ecde6]/10 blur-3xl" />
const EYEBROW = 'text-[10px] font-semibold uppercase tracking-[0.12em] text-white/40'
const SECOND = 'inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#243652] px-3 py-2.5 text-center text-sm font-semibold text-white/80 transition-colors hover:border-white/30 hover:text-white'

const PinIcon = ({ className = 'h-3.5 w-3.5' }: { className?: string }) => (
  <svg aria-hidden className={`${className} shrink-0`} fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M17.657 16.657L13.414 20.9a2 2 0 01-2.828 0l-4.243-4.243a8 8 0 1111.314 0z" /><circle cx="12" cy="11" r="3" /></svg>
)
const CoachIcon = ({ className = 'h-3.5 w-3.5' }: { className?: string }) => (
  <svg aria-hidden className={`${className} shrink-0`} fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24"><circle cx="12" cy="8" r="4" /><path strokeLinecap="round" strokeLinejoin="round" d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2" /></svg>
)
const ClockIcon = ({ className = 'h-3.5 w-3.5' }: { className?: string }) => (
  <svg aria-hidden className={`${className} shrink-0`} fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><path strokeLinecap="round" strokeLinejoin="round" d="M12 7v5l3 2" /></svg>
)

/** "Tue 8 Dec" */
const ukShortDate = (ms: number) => new Date(ms).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/London' }).replace(',', '')

export default function ParentScheduleTop({
  hero, thisWeek, mySchedule, nowMs,
  retentionEnabled, retentionPercent, retentionMonths,
}: {
  hero: Hero | null
  thisWeek: Hero[]
  mySchedule: ScheduleSlot[]
  nowMs: number
  retentionEnabled: boolean
  retentionPercent: number
  retentionMonths: number | null
}) {
  // Nothing booked yet: point them to the classes below.
  if (mySchedule.length === 0) {
    return (
      <section className={`${CARD} text-center`}>
        {GLOW}
        <div className="relative">
          <p className="text-base font-bold text-white">No sessions booked yet</p>
          <p className="mt-1 text-sm text-white/55">Browse the classes below and book your child in — your week will appear here.</p>
        </div>
      </section>
    )
  }

  const rel = hero ? relativeLabel(hero.whenMs, nowMs) : null
  const directions = hero ? directionsUrl(hero.location) : null
  // This week's chip for each booking (folded into the list rather than a second list).
  const weekChip = new Map<string, string>()
  for (const s of thisWeek) if (!weekChip.has(s.enrolmentId)) weekChip.set(s.enrolmentId, relativeLabel(s.whenMs, nowMs))

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* ── Next session: shown once ── */}
      {hero && (
        <section className={CARD} data-testid="schedule-next-session">
          {GLOW}
          <div className="relative rounded-2xl border border-[#4ecde6]/25 bg-[#4ecde6]/[0.06] px-4 py-3.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#4ecde6]">Next session</p>
              {rel && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#4ecde6]/40 px-2.5 py-0.5 text-[11px] font-bold text-[#4ecde6]">
                  {rel === 'Today' && <span aria-hidden className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#4ecde6]" />}
                  {rel}
                </span>
              )}
            </div>
            <p className="mt-1 text-lg font-bold leading-tight text-white">
              {ukShortDate(hero.whenMs)}{hero.timeSlot ? `, ${hero.timeSlot}` : ''}
            </p>
            <p className="text-sm text-white/70">{hero.playerName}&rsquo;s {hero.groupName}</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-white/50">
              {hero.dayOfWeek && <span>{hero.dayOfWeek}</span>}
              {hero.location && <span className="inline-flex min-w-0 items-center gap-1"><PinIcon />{hero.location}</span>}
              {hero.coachName && <span className="inline-flex min-w-0 max-w-[180px] items-center gap-1"><CoachIcon /><span className="truncate">{hero.coachName}</span></span>}
            </div>
          </div>
          <div className="relative mt-3 grid grid-cols-2 gap-2">
            {directions
              ? <a href={directions} target="_blank" rel="noopener noreferrer" className={SECOND} data-testid="schedule-directions"><PinIcon />Directions</a>
              : <span className={`${SECOND} pointer-events-none opacity-40`}><PinIcon />No venue set</span>}
            <Link href="/dashboard/messages" className={SECOND}>
              <svg aria-hidden className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.86 9.86 0 01-4-.8L3 20l1.3-3.9A7.96 7.96 0 013 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" /></svg>
              Message coach
            </Link>
          </div>
          <p className="relative mt-2 text-center text-[11px] text-white/40">Can&rsquo;t make it? Message your coach.</p>
        </section>
      )}

      {/* ── Everything booked ── */}
      <section className={CARD}>
        <div className="mb-2 flex items-center justify-between">
          <p className={EYEBROW}>My schedule</p>
          <span className={EYEBROW}>
            {mySchedule.length} booked · {thisWeek.length} session{thisWeek.length !== 1 ? 's' : ''} this week
          </span>
        </div>
        <ul className="divide-y divide-white/[0.06]">
          {mySchedule.map((s) => {
            const chip = weekChip.get(s.enrolmentId)
            return (
              <li key={s.enrolmentId} className="flex items-center gap-3 py-3">
                <div className="flex w-12 shrink-0 flex-col items-center justify-center rounded-xl border border-[#243652] bg-[#0b1524] py-1.5">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-white/40">{(s.dayOfWeek || '—').slice(0, 3)}</span>
                  <ClockIcon className="mt-0.5 h-3 w-3 text-[#4ecde6]" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-center gap-2">
                    <p className="truncate text-[14px] font-semibold text-white">{s.playerName}</p>
                    {chip && (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#1d2c42] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#93a2ba]">
                        <span aria-hidden className="h-[5px] w-[5px] rounded-full bg-[#4ecde6]" />{chip}
                      </span>
                    )}
                  </div>
                  <p className="truncate text-[12px] text-white/60">{s.groupName}</p>
                  <p className="truncate text-[11px] text-[#7d8ba3]">{[s.dayOfWeek, s.timeSlot, s.location, s.coachName].filter(Boolean).join(' · ')}</p>
                </div>
                <div className="shrink-0">
                  <CancelBookingButton
                    enrolmentId={s.enrolmentId}
                    playerId={s.playerId}
                    className={s.groupName}
                    retentionEnabled={retentionEnabled}
                    retentionPercent={retentionPercent}
                    retentionMonths={retentionMonths}
                  />
                </div>
              </li>
            )
          })}
        </ul>
      </section>
    </div>
  )
}
