// ============================================================================
// CommandCentre — Dashboard MVP (owner-first), flag-gated by DASHBOARD_MVP_ENABLED.
//
// Server component. Pure presentation over metrics computed in the dashboard
// loader (page.tsx). Leads with money + priorities + growth, in that order —
// "here's what matters and what to do next", not "here's what happened".
//
// Display-layer only: no writes, no Stripe, no schema. Reuses the existing
// DashboardActionQueue (priorities, deep-linked) and AcademyReadinessWidget
// (adaptive Activate state for not-yet-live academies). Recent Activity is
// deliberately omitted per the approved MVP scope.
// ============================================================================

import Link from 'next/link'
import AcademyReadinessWidget from '@/components/AcademyReadinessWidget'
import DashboardActionQueue from '@/components/DashboardActionQueue'
import AcademyHealthBar from '@/components/AcademyHealthBar'
import BookingShareBar from '@/components/BookingShareBar'
import { formatGBP, DASHBOARD_HEALTHBAR_ENABLED } from '@/lib/dashboard-metrics'

type ActionQueueCounts = React.ComponentProps<typeof DashboardActionQueue>['counts']
type ReadinessState = React.ComponentProps<typeof AcademyReadinessWidget>['state']

export interface WeekSession {
  id: string
  name: string
  day: string
  time: string | null
  location: string | null
  count: number
  capacity: number
}

export interface CommandCentreProps {
  firstName: string
  orgName: string | null
  recurringRevenue: number
  collectedThisMonth: number
  outstanding: number
  overdueAmount: number
  overdueCount: number
  activeSubs: number
  activePlayers: number
  totalPlayers: number
  playersNotPaying: number
  atRiskFamilies: number
  fifthCard: 'not_paying' | 'at_risk'
  trialFollowUps: number
  actionQueueCounts: ActionQueueCounts
  newLeadsThisWeek: number
  bookingUrl: string
  bookingSlug: string | null
  isLive: boolean
  readiness: ReadinessState
  weekSessions: WeekSession[]
  // Phase 2A·1A — already-computed metrics, used only when the Health Bar
  // is enabled. Optional so existing flag-OFF callers are unaffected.
  revenueTrend?: number
  attendanceRate?: number
}

// KPI cell — lives inside a single hairline-divided container (the grid
// supplies gap-px dividers). Values are always white; semantic colour is
// reserved for small delta/count spans inside `sub`.
//
// First-run: `ghosted` renders a zero value muted (not a bold white
// failure) and promotes the sub-line to guidance copy. Defaults to false,
// so every existing call site renders byte-identically.
function StatCard({
  label, value, sub, href, ghosted = false,
}: {
  label: string
  value: string
  sub?: React.ReactNode
  href?: string
  ghosted?: boolean
}) {
  const inner = (
    <div className="h-full bg-[#0f1a2b] p-4 transition hover:bg-[#142236]/40">
      <p className="text-[10px] font-mono uppercase tracking-[0.15em] text-[#7d8ba3]">{label}</p>
      {ghosted ? (
        <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums text-[#7d8ba3]">{value}</p>
      ) : (
        <p className="mt-1 text-2xl font-bold tracking-tight tabular-nums text-[#eef2f9]">{value}</p>
      )}
      {sub && (ghosted
        ? <p className="mt-1 text-[11px] leading-relaxed text-[#93a2ba]">{sub}</p>
        : <p className="mt-0.5 text-[11px] text-[#7d8ba3]">{sub}</p>)}
    </div>
  )
  return href ? <Link href={href} className="block h-full">{inner}</Link> : inner
}

// ════════════════════════════════════════════════════════════════════════
// First-run setup journey — renders INSTEAD of the action queue while the
// academy has zero classes OR zero players (dead-£0 state). Disappears
// entirely once both exist, at which point the dashboard is byte-identical
// to today. Pure presentation over props already computed in page.tsx:
// no new queries, no writes.
//   Step 2 done  = readiness.stripeReadiness === 'ready_to_take_payments'
//   Step 3 done  = weekSessions.length > 0   (all training_groups rows)
//   Step 4 done  = totalPlayers > 0          (a signup proves sharing worked)
// Exactly ONE cyan primary — the current (first incomplete) step. Later
// incomplete steps render a ghost "After step N" non-link.
// ════════════════════════════════════════════════════════════════════════
function FirstRunJourney({
  stripeReady, hasClasses, hasAnyPlayers, bookingUrl,
}: {
  stripeReady: boolean
  hasClasses: boolean
  hasAnyPlayers: boolean
  bookingUrl: string
}) {
  const steps: Array<{
    title: string
    desc: string
    done: boolean
    cta: { label: string; href: string } | null
  }> = [
    {
      title: 'Create your account',
      desc: 'Done — welcome aboard',
      done: true,
      cta: null,
    },
    {
      title: 'Connect Stripe so parents can pay you',
      desc: stripeReady
        ? 'Done — payouts go straight to your bank'
        : 'Payouts go straight to your bank — no invoices to chase.',
      done: stripeReady,
      cta: { label: 'Connect Stripe', href: '/dashboard/settings?tab=billing' },
    },
    {
      title: 'Create your first class',
      desc: 'Name, day, time, price — 2 minutes. Everything else hangs off this.',
      done: hasClasses,
      cta: { label: 'Create a class', href: '/dashboard/groups' },
    },
    {
      title: 'Share your booking page',
      desc: 'Parents book & pay themselves — no forms, no chasing.',
      done: hasAnyPlayers,
      // Anchor-scrolls to the existing share bar panel below (or Settings
      // when no booking slug exists yet, since the share panel is hidden).
      cta: { label: 'Share your page', href: bookingUrl ? '#share-booking-page' : '/dashboard/settings' },
    },
  ]

  const doneCount = steps.filter((s) => s.done).length
  const currentIdx = steps.findIndex((s) => !s.done)
  const pct = Math.round((doneCount / steps.length) * 100)

  return (
    <div className="overflow-hidden rounded-2xl border border-[#1d2c42] bg-[#0f1a2b]">
      {/* Header — title + progress */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1d2c42] px-4 py-3.5 sm:px-5">
        <p className="text-sm font-semibold text-[#eef2f9]">Get set up — about 10 minutes</p>
        <span className="flex items-center gap-2.5">
          <span className="h-1 w-[120px] overflow-hidden rounded-full bg-[#1d2c42]">
            <span className="block h-full rounded-full bg-[#4ecde6]" style={{ width: `${pct}%` }} />
          </span>
          <span className="font-mono text-[10px] tabular-nums text-[#7d8ba3]">{doneCount}/{steps.length}</span>
        </span>
      </div>

      {steps.map((step, i) => {
        const isCurrent = i === currentIdx
        const isFutureTodo = !step.done && !isCurrent
        return (
          <div
            key={step.title}
            className={`grid grid-cols-[26px_1fr_auto] items-center gap-3 px-4 py-3 sm:px-5 ${i > 0 ? 'border-t border-[#1d2c42]' : ''}`}
          >
            {/* Status circle */}
            {step.done ? (
              <span aria-hidden className="grid h-[22px] w-[22px] place-items-center rounded-full bg-[#67c79a]/15 font-mono text-[10px] text-[#67c79a]"></span>
            ) : isCurrent ? (
              <span aria-hidden className="grid h-[22px] w-[22px] place-items-center rounded-full bg-[#4ecde6]/15 font-mono text-[10px] text-[#4ecde6] shadow-[0_0_0_4px_rgba(78,205,230,0.06)]">{i + 1}</span>
            ) : (
              <span aria-hidden className="grid h-[22px] w-[22px] place-items-center rounded-full border border-[#293b58] font-mono text-[10px] text-[#7d8ba3]">{i + 1}</span>
            )}

            {/* Title + description */}
            <div className="min-w-0">
              <p className={step.done
                ? 'text-[13px] font-semibold text-[#93a2ba] line-through decoration-[#93a2ba]/40'
                : 'text-[13px] font-semibold text-[#eef2f9]'}
              >
                {step.title}
              </p>
              <p className="mt-px text-[11px] text-[#7d8ba3]">{step.desc}</p>
            </div>

            {/* Right-hand action — one cyan primary per moment (the current step) */}
            {step.done ? (
              <span className="font-mono text-[9.5px] uppercase tracking-[0.08em] text-[#67c79a]">Done</span>
            ) : isCurrent && step.cta ? (
              step.cta.href.startsWith('#') ? (
                <a
                  href={step.cta.href}
                  className="shrink-0 rounded-[9px] bg-[#4ecde6] px-3.5 py-1.5 text-[11.5px] font-bold text-[#04141a] transition hover:opacity-90"
                >
                  {step.cta.label}
                </a>
              ) : (
                <Link
                  href={step.cta.href}
                  className="shrink-0 rounded-[9px] bg-[#4ecde6] px-3.5 py-1.5 text-[11.5px] font-bold text-[#04141a] transition hover:opacity-90"
                >
                  {step.cta.label}
                </Link>
              )
            ) : isFutureTodo ? (
              <span className="shrink-0 rounded-[9px] border border-[#293b58] px-3.5 py-1.5 text-[11.5px] font-semibold text-[#93a2ba]">
                After step {currentIdx + 1}
              </span>
            ) : null}
          </div>
        )
      })}
    </div>
  )
}

export default function CommandCentre(props: CommandCentreProps) {
  const {
    firstName, orgName, recurringRevenue, collectedThisMonth, outstanding,
    overdueAmount, overdueCount, activeSubs, activePlayers, totalPlayers,
    playersNotPaying, atRiskFamilies, fifthCard, trialFollowUps,
    actionQueueCounts, newLeadsThisWeek, bookingUrl, bookingSlug, isLive,
    readiness, weekSessions, revenueTrend = 0, attendanceRate = 0,
  } = props

  const fifth = fifthCard === 'not_paying'
    ? {
      label: 'Players Not Paying',
      value: String(playersNotPaying),
      sub: `${totalPlayers} on roster · convert →`,
      href: '/dashboard/players?filter=no_sub',
    }
    : {
      label: 'At-Risk Families',
      value: String(atRiskFamilies),
      sub: 'needing attention →',
      href: '/dashboard/parents?filter=needs_attention',
    }

  const sessionsWithTimes = weekSessions.filter((s) => s.time)

  // ── First-run derivations — all from props already computed in page.tsx ──
  // weekSessions is built from EVERY training_groups row for the org (not
  // just timed ones), so its length is the academy's class count.
  // totalPlayers (any player row) rather than activePlayers (enrolled AND
  // paying) gates the journey, so an established academy whose subs lapse
  // can never regress into the setup card.
  const hasClasses = weekSessions.length > 0
  const hasAnyPlayers = totalPlayers > 0
  const isFirstRun = !hasClasses || !hasAnyPlayers
  const stripeReady = readiness.stripeReadiness === 'ready_to_take_payments'

  // ════════════════════════════════════════════════════════════════════════
  // Phase 2A · Phase 1A — Health Bar + 6-card Snapshot + promoted Action
  // Centre. Rendered ONLY when DASHBOARD_HEALTHBAR_ENABLED is on. The flag-OFF
  // path below is left byte-identical to today's live CommandCentre.
  // Pure composition over props already passed in — no new data.
  // ════════════════════════════════════════════════════════════════════════
  if (DASHBOARD_HEALTHBAR_ENABLED) {

    // ── Oct 2026 — the calm dashboard. Same numbers, fewer of them, and no
    // alarm counts. The old "Today · 117 actions" queue listed every family as
    // at risk and every child as an attendance risk; an owner learned to
    // ignore it. Now: what the academy earns, the two things that are real
    // problems (a failed payment, a trial nobody followed up), this week's
    // classes, and the booking link. The softer counts (reviews due, not been
    // in a while) are one quiet line of links, not a list of warnings. ──
    const allClear = isLive && stripeReady && overdueCount === 0
      && (readiness.isPilot || readiness.trialDaysRemaining == null || readiness.trialDaysRemaining > 7)
    const todo: Array<{ key: string; text: string; href: string; cta: string }> = []
    if (actionQueueCounts.paymentIssues > 0) todo.push({
      key: 'pay',
      text: `${actionQueueCounts.paymentIssues} ${actionQueueCounts.paymentIssues === 1 ? 'family has' : 'families have'} a payment problem`,
      href: '/dashboard/parents?filter=payment_issues', cta: 'See who',
    })
    if (overdueCount > 0) todo.push({
      key: 'overdue',
      text: `${overdueCount} overdue ${overdueCount === 1 ? 'payment' : 'payments'}, ${formatGBP(overdueAmount)} to collect`,
      href: '/dashboard/payments?tab=overview&filter=overdue', cta: 'Chase',
    })
    if (trialFollowUps > 0) todo.push({
      key: 'trial',
      text: `${trialFollowUps} ${trialFollowUps === 1 ? 'trial is' : 'trials are'} waiting on a follow-up`,
      href: '/dashboard/enrolments#trial-followup', cta: 'Follow up',
    })
    if (newLeadsThisWeek > 0) todo.push({
      key: 'leads',
      text: `${newLeadsThisWeek} new ${newLeadsThisWeek === 1 ? 'enquiry' : 'enquiries'} this week`,
      href: '/dashboard/leads', cta: 'Open',
    })
    const softer: Array<{ text: string; href: string }> = []
    if (actionQueueCounts.reviewsDue > 0) softer.push({ text: `${actionQueueCounts.reviewsDue} player reports due`, href: '/dashboard/reviews' })
    if (actionQueueCounts.attendanceRisks > 0) softer.push({ text: `${actionQueueCounts.attendanceRisks} not been in a while`, href: '/dashboard/players?filter=attendance_risk' })
    const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
    const week = [...sessionsWithTimes].sort((x, y) => (DAYS.indexOf(x.day) + 1 || 9) - (DAYS.indexOf(y.day) + 1 || 9) || (x.time || '').localeCompare(y.time || ''))
    // ── Nov 2026 — the premium look. Same numbers, same links, laid out to use
    // the screen: four big figures, then this week (left) beside Needs you +
    // the booking link (right). Look only: no new queries, no writes. ──
    const londonNow = new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/London' }))
    const hour = londonNow.getHours()
    const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
    const todayLabel = londonNow.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })
    const todayIdx = (londonNow.getDay() + 6) % 7 // Monday = 0
    const dateFor = (day: string) => {
      const i = DAYS.indexOf(day)
      if (i < 0) return null
      const d = new Date(londonNow)
      d.setDate(d.getDate() + ((i - todayIdx + 7) % 7))
      return d.getDate()
    }
    const chip = (tone: 'pos' | 'neg' | 'accent' | 'warn') => ({
      pos: 'bg-[#67c79a]/15 text-[#7fd4ab]',
      neg: 'bg-[#ef8a84]/15 text-[#f3a29d]',
      accent: 'bg-[#4ecde6]/15 text-[#4ecde6]',
      warn: 'bg-[#d8a95a]/15 text-[#e2bc7a]',
    }[tone])
    const card = 'rounded-[18px] border border-white/[0.06] bg-[#0f1a2b] shadow-[0_18px_40px_rgba(0,0,0,0.32)]'
    const figure = (
      label: string, value: string, sub: React.ReactNode, href: string,
      opts: { muted?: boolean; danger?: boolean; badge?: { text: string; tone: 'pos' | 'neg' | 'accent' | 'warn' } } = {},
    ) => (
      <Link href={href} className={`${card} group flex flex-col gap-3 px-5 py-5 transition-colors hover:border-[#4ecde6]/30 hover:bg-[#122036] sm:px-6`}>
        <p className="text-[13px] font-medium text-[#a9b6ca]">{label}</p>
        <p className={`font-display text-[32px] font-extrabold leading-none tracking-[-0.02em] tabular-nums sm:text-[36px] ${opts.muted ? 'text-[#7d8ba3]' : opts.danger ? 'text-[#f3a29d]' : 'text-white'}`}>{value}</p>
        <p className="flex flex-wrap items-center gap-2 text-[12.5px] text-[#8c9ab0]">
          {opts.badge && <span className={`rounded-full px-2 py-0.5 font-semibold ${chip(opts.badge.tone)}`}>{opts.badge.text}</span>}
          <span>{sub}</span>
        </p>
      </Link>
    )
    const collectedPct = recurringRevenue > 0 ? Math.round((collectedThisMonth / recurringRevenue) * 100) : 0

    return (
      <div className="min-h-screen -m-6 bg-[#070d17] p-6 text-white lg:-m-8 lg:p-10">
        <div className="mx-auto max-w-[1400px] space-y-6" data-testid="calm-dashboard">
          {/* ── Greeting ── */}
          <header className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-[13px] text-[#8c9ab0]">{todayLabel}</p>
              <h1 className="mt-1 font-display text-[28px] font-extrabold tracking-[-0.02em] sm:text-[32px]">{greeting}, {firstName}</h1>
              <p className="mt-1 text-sm text-[#a9b6ca]">{orgName || 'Your academy'}</p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              {bookingSlug && (
                <Link
                  href={`/book/${bookingSlug}`}
                  className="inline-flex h-11 items-center rounded-[11px] border border-white/[0.12] px-4 text-sm font-medium text-white transition-colors hover:border-[#4ecde6]"
                >
                  View booking page
                </Link>
              )}
              <Link
                href="/dashboard/players?add=1"
                className="inline-flex h-11 items-center gap-2 rounded-[11px] bg-[#4ecde6] px-4 text-sm font-semibold text-[#04141a] transition hover:opacity-90"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="M12 5v14M5 12h14" /></svg>
                Add a player
              </Link>
            </div>
          </header>

          {/* Status chips only when something about the account needs saying. */}
          {!allClear && (
            <AcademyHealthBar
              isLive={isLive}
              stripeReadiness={readiness.stripeReadiness}
              isPilot={readiness.isPilot}
              trialDaysRemaining={readiness.trialDaysRemaining}
              doneCount={readiness.doneCount}
              totalCount={readiness.totalCount}
              overdueCount={overdueCount}
              overdueAmount={overdueAmount}
            />
          )}

          {/* Pre-live: expanded readiness checklist; the money row waits until live. */}
          {!isLive && <AcademyReadinessWidget state={readiness} />}

          {/* ── The money, in four numbers ── */}
          {isLive && (
            <section aria-label="This month" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4" data-testid="dash-figures">
              {figure('Coming in each month', formatGBP(recurringRevenue),
                activeSubs === 0 ? 'Starts when your first member joins' : `from ${activeSubs} ${activeSubs === 1 ? 'membership' : 'memberships'}`,
                '/dashboard/payments', { muted: activeSubs === 0 && recurringRevenue === 0 })}
              {figure('Taken this month', formatGBP(collectedThisMonth),
                revenueTrend !== 0 ? 'vs last month' : recurringRevenue > 0 ? `of ${formatGBP(recurringRevenue)} due` : 'paid so far this month',
                '/dashboard/payments', {
                  muted: activeSubs === 0 && collectedThisMonth === 0,
                  badge: revenueTrend !== 0
                    ? { text: `${revenueTrend > 0 ? '↑' : '↓'} ${Math.abs(revenueTrend)}%`, tone: revenueTrend > 0 ? 'pos' : 'neg' }
                    : recurringRevenue > 0 ? { text: `${Math.min(collectedPct, 100)}%`, tone: 'accent' } : undefined,
                })}
              {figure('Paying players', String(activePlayers),
                activePlayers === 0 ? 'Invite your contacts to enrol' : `of ${totalPlayers} on your books`,
                activePlayers === 0 ? '/dashboard/contacts' : '/dashboard/players', { muted: activePlayers === 0 })}
              {figure('Still to collect', formatGBP(outstanding),
                overdueCount > 0 ? `${formatGBP(overdueAmount)} overdue` : 'Everyone is up to date',
                overdueCount > 0 ? '/dashboard/payments?tab=overview&filter=overdue' : '/dashboard/payments', {
                  muted: outstanding === 0,
                  danger: overdueCount > 0,
                  badge: overdueCount > 0 ? { text: `${overdueCount} overdue`, tone: 'neg' } : undefined,
                })}
            </section>
          )}

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
            {/* ── Left: this week's classes ── */}
            <div className="min-w-0 space-y-6">
              {isLive && !hasClasses && (
                <div className={`${card} p-6`}>
                  <div className="rounded-xl border border-dashed border-[#293b58] px-5 py-8 text-center">
                    <p className="text-[15px] font-semibold text-white">No classes yet</p>
                    <p className="mx-auto mt-1.5 max-w-[42ch] text-[13px] text-[#8c9ab0]">
                      Create your first class and your weekly timetable builds itself: capacity, registers, the lot.
                    </p>
                    <Link
                      href="/dashboard/groups"
                      className="mt-4 inline-flex h-10 items-center rounded-[10px] bg-[#4ecde6] px-4 text-[13px] font-semibold text-[#04141a] transition hover:opacity-90"
                    >
                      Create your first class
                    </Link>
                  </div>
                </div>
              )}

              {week.length > 0 && (
                <section aria-label="This week" className={`${card} p-5 sm:p-6`} data-testid="dash-week">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-lg font-bold">This week <span className="ml-1 text-sm font-semibold text-[#8c9ab0]">{week.length} {week.length === 1 ? 'class' : 'classes'}</span></h2>
                    <Link href="/dashboard/calendar" className="text-[13px] font-medium text-[#4ecde6] hover:text-white">Open timetable</Link>
                  </div>
                  <ul className="mt-3">
                    {week.slice(0, 8).map((s) => {
                      const pct = s.capacity > 0 ? Math.min(100, Math.round((s.count / s.capacity) * 100)) : 0
                      const full = s.capacity > 0 && s.count >= s.capacity
                      const near = !full && pct >= 85
                      const date = dateFor(s.day)
                      return (
                        <li key={s.id}>
                          <Link href={`/dashboard/groups/${s.id}`} className="-mx-2 grid grid-cols-[52px_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 rounded-xl border-t border-white/[0.05] px-2 py-3 transition-colors hover:bg-[#142236] sm:grid-cols-[52px_minmax(0,1fr)_110px_150px]">
                            <span className="flex h-[52px] w-[52px] flex-col items-center justify-center rounded-[13px] bg-[#142236]">
                              <span className="text-[11px] uppercase tracking-[0.06em] text-[#8c9ab0]">{s.day.slice(0, 3)}</span>
                              {date != null && <span className="font-display text-lg font-bold leading-tight tabular-nums">{date}</span>}
                            </span>
                            <span className="min-w-0">
                              <span className="block truncate text-[14.5px] font-semibold text-white">{s.name}</span>
                              <span className="block truncate text-[12.5px] text-[#8c9ab0]">{s.location || ' '}<span className="sm:hidden">{s.time ? `${s.location ? ' · ' : ''}${s.time}` : ''}</span></span>
                            </span>
                            <span className="hidden font-display text-sm font-semibold tabular-nums text-[#c4cfdf] sm:block">{s.time}</span>
                            <span className="flex flex-col gap-1.5">
                              <span className="flex justify-between gap-3 text-[12.5px]">
                                <span className={`font-semibold ${full ? 'text-[#f3a29d]' : near ? 'text-[#e2bc7a]' : 'text-[#8c9ab0]'}`}>
                                  {full ? 'Full' : near ? 'Nearly full' : `${Math.max(0, s.capacity - s.count)} ${s.capacity - s.count === 1 ? 'place' : 'places'}`}
                                </span>
                                <span className="font-semibold tabular-nums text-[#c4cfdf]">{s.count} / {s.capacity}</span>
                              </span>
                              <span className="block h-1.5 overflow-hidden rounded-full bg-[#1b2b44]" aria-hidden>
                                <span className={`block h-full rounded-full ${full ? 'bg-[#ef8a84]' : near ? 'bg-[#d8a95a]' : 'bg-[#4ecde6]'}`} style={{ width: `${pct}%` }} />
                              </span>
                            </span>
                          </Link>
                        </li>
                      )
                    })}
                  </ul>
                  {week.length > 8 && <p className="pt-3 text-[13px] text-[#8c9ab0]">+{week.length - 8} more on the <Link href="/dashboard/calendar" className="text-[#4ecde6] hover:text-white">timetable</Link></p>}
                </section>
              )}
            </div>

            {/* ── Right: Needs you + booking link ── */}
            <div className="min-w-0 space-y-6">
              {isLive && isFirstRun ? (
                <FirstRunJourney
                  stripeReady={stripeReady}
                  hasClasses={hasClasses}
                  hasAnyPlayers={hasAnyPlayers}
                  bookingUrl={bookingUrl}
                />
              ) : (
                <section aria-label="Needs you" className={`${card} p-5 sm:p-6`} data-testid="dash-todo">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-lg font-bold">Needs you</h2>
                    {todo.length > 0
                      ? <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${chip('neg')}`}>{todo.length} to do</span>
                      : <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${chip('pos')}`}>All clear</span>}
                  </div>
                  {todo.length === 0 ? (
                    <p className="mt-3 text-sm text-[#a9b6ca]">Nothing right now. No payment problems and no trials waiting.</p>
                  ) : (
                    <ul className="mt-3 space-y-2.5">
                      {todo.map((t) => {
                        const tone = t.key === 'pay' || t.key === 'overdue' ? '#ef8a84' : t.key === 'trial' ? '#d8a95a' : '#4ecde6'
                        return (
                          <li key={t.key} className="flex items-center gap-3.5 rounded-[13px] bg-[#142236] px-4 py-3">
                            <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: tone, boxShadow: `0 0 0 5px ${tone}22` }} />
                            <p className="min-w-0 flex-1 text-sm font-medium text-white">{t.text}</p>
                            <Link href={t.href} className="shrink-0 rounded-[9px] px-2 py-1.5 text-[13px] font-semibold text-[#4ecde6] transition-colors hover:text-white">{t.cta}</Link>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                  <p className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5 border-t border-white/[0.06] pt-4 text-[13px] text-[#8c9ab0]">
                    <Link href="/dashboard/enrolments?view=notpaying" className="hover:text-white">In a class, not paying</Link>
                    <Link href="/dashboard/parents?filter=look" className="hover:text-white">Families that need a look</Link>
                    {softer.map((x) => <Link key={x.href} href={x.href} className="hover:text-white">{x.text}</Link>)}
                  </p>
                </section>
              )}

              {bookingUrl && (
                <section id="share-booking-page" className={`${card} scroll-mt-24 p-5 sm:p-6`}>
                  <h2 className="mb-3 font-display text-lg font-bold">Your booking link</h2>
                  <BookingShareBar bookingUrl={bookingUrl} academyName={orgName} />
                  {!hasAnyPlayers && (
                    <p className="mt-3 text-[12.5px] leading-relaxed text-[#8c9ab0]">
                      This link is your shop window: parents pick a class, pay, and appear in your dashboard automatically.
                    </p>
                  )}
                </section>
              )}
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen -m-6 bg-[#080e18] p-6 text-white lg:-m-8 lg:p-8">
      <div className="mx-auto max-w-5xl space-y-6">
        {/* ── Greeting ── */}
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Good morning, {firstName}</h1>
            <p className="mt-1 text-sm text-[#93a2ba]">
              Here&apos;s what matters at {orgName || 'your academy'} today.
            </p>
          </div>
          {bookingSlug && (
            <Link
              href={`/book/${bookingSlug}`}
              className="rounded-xl border border-[#293b58] bg-transparent px-4 py-2 text-sm font-medium text-[#93a2ba] transition hover:border-[#3a4f6e] hover:text-white"
            >
              View Booking Page
            </Link>
          )}
        </header>

        {/* ── Tier 1: top stat row — one hairline-divided container ── */}
        <div className="overflow-hidden rounded-2xl border border-[#1d2c42]">
          <div className="grid grid-cols-2 gap-px bg-[#1d2c42] md:grid-cols-3 lg:grid-cols-5">
            <StatCard
              label="Recurring Revenue"
              value={`${formatGBP(recurringRevenue)}`}
              sub={`from ${activeSubs} active subscription${activeSubs === 1 ? '' : 's'}`}
              href="/dashboard/payments"
            />
            <StatCard
              label="Collected This Month"
              value={formatGBP(collectedThisMonth)}
              sub="paid so far this month"
              href="/dashboard/payments"
            />
            <StatCard
              label="Outstanding"
              value={formatGBP(outstanding)}
              sub={overdueCount > 0
                ? <><span className="text-[#e0736d]">{overdueCount} overdue</span> · chase →</>
                : 'all up to date'}
              href="/dashboard/payments"
            />
            <StatCard
              label="Trials To Follow Up"
              value={String(trialFollowUps)}
              sub="awaiting your reply →"
              href="/dashboard/enrolments#trial-followup"
            />
            <StatCard label={fifth.label} value={fifth.value} sub={fifth.sub} href={fifth.href} />
          </div>
        </div>

        {/* Decision 1: active players = enrolled AND paying (the corrected metric). */}
        <p className="-mt-3 text-xs text-[#7d8ba3]">
          <span className="font-semibold text-[#93a2ba]">{activePlayers}</span> of {totalPlayers} players active (enrolled &amp; paying)
        </p>

        {/* ── Adaptive Activate state (collapses to a summary once live) ── */}
        <AcademyReadinessWidget state={readiness} />

        {/* ── Tier 1+2: priorities · revenue · share ── */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Priorities (reused) */}
          <div className="lg:col-span-1">
            <DashboardActionQueue counts={actionQueueCounts} />
          </div>

          {/* Revenue overview triad */}
          <div className="rounded-2xl border border-[#1d2c42] bg-[#0f1a2b] p-5 lg:col-span-1">
            <p className="mb-4 text-[10px] font-mono uppercase tracking-[0.15em] text-[#7d8ba3]">Revenue Overview</p>
            <div className="space-y-3">
              <div className="flex items-baseline justify-between">
                <span className="text-sm text-[#93a2ba]">Collected this month</span>
                <span className="text-lg font-bold tabular-nums text-[#eef2f9]">{formatGBP(collectedThisMonth)}</span>
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-sm text-[#93a2ba]">Outstanding{overdueCount > 0 ? <span className="text-[#e0736d]">{` (${formatGBP(overdueAmount)} overdue)`}</span> : ''}</span>
                <span className="text-lg font-bold tabular-nums text-[#eef2f9]">{formatGBP(outstanding)}</span>
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-sm text-[#93a2ba]">Recurring (forecast)</span>
                <span className="text-lg font-bold tabular-nums text-[#eef2f9]">{formatGBP(recurringRevenue)}<span className="text-xs text-[#7d8ba3]">/mo</span></span>
              </div>
            </div>
            <Link href="/dashboard/payments" className="mt-4 inline-block text-xs font-medium text-[#4ecde6] hover:underline">
              View payments →
            </Link>
          </div>

          {/* Academy Live + share */}
          <div className="rounded-2xl border border-[#1d2c42] bg-[#0f1a2b] p-5 lg:col-span-1">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-[10px] font-mono uppercase tracking-[0.15em] text-[#7d8ba3]">Academy Live</p>
              {isLive && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#1d2c42] px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider text-[#93a2ba]">
                  <span aria-hidden className="h-[5px] w-[5px] shrink-0 rounded-full bg-[#67c79a]" />
                  Live
                </span>
              )}
            </div>
            <p className="mb-3 text-sm text-[#93a2ba]">
              {isLive ? 'Your booking page is live — share it to get more players.' : 'Finish setup to take your booking page live.'}
            </p>
            {bookingUrl
              ? <BookingShareBar bookingUrl={bookingUrl} academyName={orgName} />
              : <p className="text-xs text-[#7d8ba3]">Set your academy URL in Settings to share your booking page.</p>}
            {newLeadsThisWeek > 0 && (
              <Link href="/dashboard/leads" className="mt-3 inline-block text-xs font-medium text-[#4ecde6] hover:underline">
                {newLeadsThisWeek} new lead{newLeadsThisWeek === 1 ? '' : 's'} this week →
              </Link>
            )}
          </div>
        </div>

        {/* ── Tier 4: operations — this week's sessions (adaptive) ── */}
        {sessionsWithTimes.length > 0 && (
          <div className="rounded-2xl border border-[#1d2c42] bg-[#0f1a2b] p-5">
            <div className="mb-4 flex items-center justify-between">
              <p className="text-[10px] font-mono uppercase tracking-[0.15em] text-[#7d8ba3]">This Week&apos;s Sessions</p>
              <Link href="/dashboard/calendar" className="text-xs font-medium text-[#4ecde6] hover:underline">Full timetable →</Link>
            </div>
            <ul className="divide-y divide-[#1d2c42]">
              {sessionsWithTimes.slice(0, 6).map((s) => (
                <li key={s.id} className="flex items-center justify-between py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-medium text-[#eef2f9]">{s.name}</p>
                    <p className="text-[11px] text-[#7d8ba3]">{s.day}{s.time ? ` · ${s.time}` : ''}{s.location ? ` · ${s.location}` : ''}</p>
                  </div>
                  <span className="shrink-0 font-mono text-[12px] tabular-nums text-[#93a2ba]">{s.count}/{s.capacity}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  )
}
