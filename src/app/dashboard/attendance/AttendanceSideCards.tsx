// Attendance page — right-hand premium cards (Dec 2026 look).
// Pure presentation plus a pure summary over attendance rows the page has
// already loaded. No writes, no extra queries.

import Link from 'next/link'

export interface RecentAttendanceRow {
  player_id: string
  group_id: string | null
  session_date: string // YYYY-MM-DD
  present: boolean
}

export interface PlayerGroupRun {
  playerId: string
  groupId: string
  streak: number // present in a row, most recent first
  absences: number // absent in a row, most recent first
  lastDate: string
}

export interface RecentSummary {
  month: { present: number; total: number; sessions: number; rate: number | null }
  weeks: { start: string; present: number; total: number; rate: number | null }[]
  runs: PlayerGroupRun[]
  byGroupDate: Record<string, { present: number; total: number }>
}

const DAY_MS = 86_400_000

function toDate(ymd: string): Date {
  return new Date(`${ymd}T00:00:00Z`)
}
function toYmd(d: Date): string {
  return d.toISOString().slice(0, 10)
}

/** Today's date in the UK as YYYY-MM-DD. */
export function ukToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date())
}

/** Monday of the week containing `ymd`. */
export function mondayOf(ymd: string): string {
  const d = toDate(ymd)
  const offset = (d.getUTCDay() + 6) % 7
  return toYmd(new Date(d.getTime() - offset * DAY_MS))
}

export function addDays(ymd: string, days: number): string {
  return toYmd(new Date(toDate(ymd).getTime() + days * DAY_MS))
}

/**
 * Summarise recent attendance rows: this calendar month's rate, a rate per
 * week (Mon–Sun) for the last `weekCount` weeks, each player's current run per
 * class, and present/total per class+date (so a class tile can say "Done").
 */
export function summariseRecent(rows: RecentAttendanceRow[], today: string, weekCount = 5): RecentSummary {
  const monthStart = `${today.slice(0, 7)}-01`
  const month = { present: 0, total: 0, sessions: 0, rate: null as number | null }
  const monthSessions = new Set<string>()

  const thisMonday = mondayOf(today)
  const weeks = Array.from({ length: weekCount }, (_, i) => ({
    start: addDays(thisMonday, -7 * (weekCount - 1 - i)),
    present: 0,
    total: 0,
    rate: null as number | null,
  }))

  const byGroupDate: Record<string, { present: number; total: number }> = {}
  const byPlayerGroup = new Map<string, RecentAttendanceRow[]>()

  for (const r of rows) {
    if (!r.group_id) continue
    const gd = `${r.group_id}|${r.session_date}`
    const slot = byGroupDate[gd] || (byGroupDate[gd] = { present: 0, total: 0 })
    slot.total++
    if (r.present) slot.present++

    if (r.session_date >= monthStart && r.session_date <= today) {
      month.total++
      if (r.present) month.present++
      monthSessions.add(gd)
    }
    for (const w of weeks) {
      if (r.session_date >= w.start && r.session_date < addDays(w.start, 7)) {
        w.total++
        if (r.present) w.present++
        break
      }
    }

    const key = `${r.player_id}__${r.group_id}`
    const list = byPlayerGroup.get(key)
    if (list) list.push(r)
    else byPlayerGroup.set(key, [r])
  }

  month.sessions = monthSessions.size
  month.rate = month.total > 0 ? Math.round((month.present / month.total) * 100) : null
  for (const w of weeks) w.rate = w.total > 0 ? Math.round((w.present / w.total) * 100) : null

  const runs: PlayerGroupRun[] = []
  for (const list of byPlayerGroup.values()) {
    list.sort((a, b) => b.session_date.localeCompare(a.session_date))
    let streak = 0
    for (const r of list) {
      if (r.present) streak++
      else break
    }
    let absences = 0
    for (const r of list) {
      if (!r.present) absences++
      else break
    }
    runs.push({ playerId: list[0].player_id, groupId: list[0].group_id as string, streak, absences, lastDate: list[0].session_date })
  }

  return { month, weeks, runs, byGroupDate }
}

// ─── Presentation ───────────────────────────────────────────────────────────

const card = 'rounded-[18px] border bg-[#0f1a2b] p-5 shadow-[0_18px_40px_rgba(0,0,0,0.32)] sm:px-[22px]'

function shortDate(ymd: string): string {
  return toDate(ymd).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
}

export function MonthRateCard({
  title,
  summary,
  emptyText,
}: {
  title: string
  summary: RecentSummary
  emptyText: string
}) {
  const { month, weeks } = summary
  const lastIdx = weeks.length - 1
  return (
    <section className={`${card} flex flex-col gap-3 border-white/[0.06]`}>
      <span className="text-[13px] font-medium text-[#a9b6ca]">{title}</span>
      <span className="font-display text-[38px] font-extrabold leading-none tracking-[-0.02em] tabular-nums text-[#f2f5fb]">
        {month.rate === null ? '—' : `${month.rate}%`}
      </span>
      <div className="flex h-16 items-end gap-1.5" aria-label="Attendance by week">
        {weeks.map((w, i) => (
          <div
            key={w.start}
            title={w.rate === null ? `Week of ${shortDate(w.start)}: no sessions marked` : `Week of ${shortDate(w.start)}: ${w.rate}% (${w.present} of ${w.total})`}
            className={`flex-1 rounded-t-[6px] rounded-b-[3px] ${w.rate === null ? 'bg-white/[0.05]' : i === lastIdx ? 'bg-[#4ecde6]' : 'bg-[#24405f]'}`}
            style={{ height: w.rate === null ? 4 : Math.max(6, Math.round((w.rate / 100) * 64)) }}
          />
        ))}
      </div>
      <div className="flex justify-between text-[11px] tabular-nums text-[#8c9ab0]">
        <span>w/c {shortDate(weeks[0].start)}</span>
        <span>This week</span>
      </div>
      <span className="text-[12.5px] font-semibold text-[#7fd4ab]">
        {month.total > 0
          ? `${month.present} of ${month.total} marked here · ${month.sessions} ${month.sessions === 1 ? 'session' : 'sessions'}`
          : emptyText}
      </span>
    </section>
  )
}

export interface MissedItem {
  key: string
  name: string
  cls: string
  href: string
  linkLabel: string
}

export function MissedCard({ items, moreHref }: { items: MissedItem[]; moreHref?: string }) {
  const shown = items.slice(0, 6)
  return (
    <section className={`${card} flex flex-col gap-3 border-[rgba(224,115,109,0.28)]`}>
      <h2 className="font-display text-[17px] font-extrabold tracking-[-0.01em] text-[#f2f5fb]">Missed 2 in a row</h2>
      {items.length === 0 ? (
        <span className="text-[12.5px] text-[#a9b6ca]">Nobody has missed their last two sessions. Good going.</span>
      ) : (
        <>
          <span className="text-[12.5px] text-[#a9b6ca]">Worth a quick message before they drift away.</span>
          {shown.map((m) => (
            <div key={m.key} className="flex items-center justify-between gap-3 rounded-[11px] bg-[#142236] px-3 py-2.5">
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="truncate text-[13.5px] font-semibold text-[#f2f5fb]">{m.name}</span>
                <span className="truncate text-xs text-[#8c9ab0]">{m.cls}</span>
              </div>
              <Link href={m.href} className="shrink-0 text-[13px] font-semibold text-[#4ecde6] hover:text-[#8fe3f2]">
                {m.linkLabel}
              </Link>
            </div>
          ))}
          {items.length > shown.length && (
            <span className="text-xs text-[#8c9ab0]">
              and {items.length - shown.length} more
              {moreHref && (
                <>
                  {' · '}
                  <Link href={moreHref} className="font-semibold text-[#4ecde6] hover:text-[#8fe3f2]">See all</Link>
                </>
              )}
            </span>
          )}
        </>
      )}
    </section>
  )
}

export interface StreakItem {
  key: string
  name: string
  cls?: string
  n: number
}

export function StreaksCard({ items, note }: { items: StreakItem[]; note?: string }) {
  return (
    <section className={`${card} flex flex-col gap-2.5 border-white/[0.06]`}>
      <h2 className="font-display text-[17px] font-extrabold tracking-[-0.01em] text-[#f2f5fb]">Longest streaks</h2>
      {note && <span className="text-xs text-[#8c9ab0]">{note}</span>}
      {items.length === 0 ? (
        <span className="text-[12.5px] text-[#a9b6ca]">No streaks yet. Two sessions in a row starts one.</span>
      ) : (
        items.map((s) => (
          <div key={s.key} className="flex items-baseline justify-between gap-3 text-[13.5px]">
            <span className="min-w-0 truncate text-[#c4cfdf]">
              {s.name}
              {s.cls && <span className="ml-1.5 text-xs text-[#8c9ab0]">{s.cls}</span>}
            </span>
            <span className="shrink-0 font-display font-extrabold tabular-nums text-[#e2bc7a]">
              {s.n} {s.n === 1 ? 'session' : 'sessions'}
            </span>
          </div>
        ))
      )}
    </section>
  )
}
