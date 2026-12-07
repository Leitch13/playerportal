/**
 * §3 Active Classes — current participation only. NO upgrade products here.
 *
 * Per-class row:
 *   • class name + day + time + location + coach
 *   • assigned child
 *   • actions: View Schedule (deep link) · Cancel Class (reuses existing
 *     CancelBookingButton — same modal the Schedule page uses, props
 *     read from org retention config)
 *
 * "Change class" is intentionally NOT here — that's a Schedule-page
 * action (parent un-enrols then re-enrols elsewhere). The "View Schedule"
 * link covers that route.
 */
import Link from 'next/link'
import CancelBookingButton from '../schedule/CancelBookingButton'

export interface ActiveClass {
  id: string                  // enrolment id
  player_id: string
  group_id: string
  group: {
    name: string
    day_of_week: string | null
    time_slot: string | null
    location: string | null
    coach: { full_name: string } | null
  } | null
  child: {
    first_name: string
    last_name: string
  } | null
}

export default function ActiveClassesList({
  classes,
  retentionEnabled,
  retentionPercent,
  retentionMonths,
}: {
  classes: ActiveClass[]
  retentionEnabled: boolean
  retentionPercent: number
  retentionMonths: number | null
}) {
  if (classes.length === 0) {
    return (
      <section className="relative overflow-hidden rounded-3xl border border-[#243652] bg-gradient-to-b from-[#132238] to-[#0d1726] shadow-[0_18px_40px_-24px_rgba(0,0,0,0.9)] p-6 text-center" data-testid="active-classes-empty">
        <h2 className="text-[10px] font-semibold uppercase tracking-[0.12em] text-white/40 mb-2">Active classes</h2>
        <p className="text-sm text-white/70 mb-4">You&apos;re not enrolled in any classes yet.</p>
        <Link
          href="/dashboard/schedule"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold bg-[#4ecde6] text-[#04141a] hover:opacity-90 transition-opacity"
        >
          Browse the schedule →
        </Link>
      </section>
    )
  }

  return (
    // testid is `current-classes` — the production DOM contract from the
    // Membership Hub Quick Wins (2e1e255); the Parent Hub validation
    // surface asserts on this exact name.
    <section className="space-y-3" data-testid="current-classes">
      <div className="flex items-baseline justify-between">
        <h2 className="text-[10px] font-semibold uppercase tracking-[0.12em] text-white/40">Active classes</h2>
        <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-white/40">{classes.length} {classes.length === 1 ? 'class' : 'classes'}</span>
      </div>
      <div className="relative overflow-hidden rounded-3xl border border-[#243652] bg-gradient-to-b from-[#132238] to-[#0d1726] shadow-[0_18px_40px_-24px_rgba(0,0,0,0.9)] divide-y divide-white/[0.06]">
        {classes.map(c => (
          <div key={c.id} className="p-4 flex items-center justify-between gap-3 flex-wrap" data-testid="active-classes-row">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-1 flex-wrap">
                <h3 className="text-[15px] font-bold text-white truncate">{c.group?.name || '(Class name unavailable)'}</h3>
                {c.child && (
                  <span className="rounded-full border border-[#1d2c42] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#93a2ba]">
                    {c.child.first_name}
                  </span>
                )}
              </div>
              <p className="text-xs text-[#7d8ba3] leading-relaxed">
                {c.group?.day_of_week || 'Day TBA'}
                {c.group?.time_slot && <> · {c.group.time_slot}</>}
                {c.group?.location && <> · {c.group.location}</>}
                {c.group?.coach?.full_name && <> · Coach {c.group.coach.full_name}</>}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Link
                href="/dashboard/schedule"
                className="rounded-xl border border-[#243652] px-3 py-2 text-xs font-semibold text-white/80 transition-colors hover:border-white/30 hover:text-white"
              >
                View schedule
              </Link>
              <CancelBookingButton
                enrolmentId={c.id}
                playerId={c.player_id}
                className={c.group?.name}
                retentionEnabled={retentionEnabled}
                retentionPercent={retentionPercent}
                retentionMonths={retentionMonths}
              />
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}
