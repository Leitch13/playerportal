/**
 * Player Reports Glow-Up — Phase 1A + 1B (presentation + derivation only).
 *
 * Re-presents the SAME loaded reviews as a premium player-development view:
 * hero (avatar/initials + position + age-group), overall score + stars +
 * progress-since-last + a mini progress sparkline, top strength / focus area,
 * an expandable full breakdown (skill-breakdown RADAR this-vs-last, category
 * scores table with vs-last + trend arrows, development insights, coach
 * summary), and an upgraded previous-reports timeline.
 *
 * Everything is DERIVED client-side from data already fetched by the page —
 * no new queries (avatar/position are read-only fields on the existing player
 * join), no writes, no schema, no scoring / publishing / parent / email /
 * visibility / business-logic changes. Flag-gated at the page level
 * (REPORTS_REDESIGN_ENABLED); off → original list. Server component; native
 * <details> + SVG, no client JS.
 */
import ReportResendButton from './ReportResendButton'
import { reportStatus } from '@/lib/report-status'
import ScoreBadge from '@/components/ScoreBadge'
import type { NormalizedCategory } from '@/lib/scoring-categories'

type Review = Record<string, unknown> & {
  id: string
  review_date: string
  strengths?: string | null
  focus_next?: string | null
  parent_summary?: string | null
  scores?: Record<string, number> | null
  emailed_at?: string | null
  viewed_at?: string | null
  player?: { first_name: string; last_name: string; age_group?: string | null; photo_url?: string | null; position?: string | null; parent?: { full_name: string | null; email: string | null } | null } | null
  coach?: { full_name: string } | null
}

/* ── pure derivations (no I/O) ── */

function scoreFor(review: Review, cat: NormalizedCategory): number | null {
  const v = review.scores?.[cat.key] ?? (review as Record<string, unknown>)[cat.key]
  return typeof v === 'number' ? v : null
}
function avgOf(review: Review, cats: NormalizedCategory[]): number | null {
  const vals = cats.map((c) => scoreFor(review, c)).filter((v): v is number => v != null)
  if (!vals.length) return null
  return vals.reduce((a, b) => a + b, 0) / vals.length
}
type CatRow = { label: string; score: number; last: number | null; delta: number | null }
function categoryRows(latest: Review, previous: Review | null, cats: NormalizedCategory[]): CatRow[] {
  return cats
    .map((c) => {
      const score = scoreFor(latest, c)
      if (score == null) return null
      const last = previous ? scoreFor(previous, c) : null
      const delta = last != null ? Math.round((score - last) * 10) / 10 : null
      return { label: c.label, score, last, delta }
    })
    .filter((x): x is CatRow => x != null)
}
function insights(rows: CatRow[], history: Review[], cats: NormalizedCategory[]) {
  const withDelta = rows.filter((r) => r.delta != null) as (CatRow & { delta: number })[]
  const strongest = rows.length ? rows.reduce((a, b) => (b.score > a.score ? b : a)) : null
  const mostImproved = withDelta.length ? withDelta.reduce((a, b) => (b.delta > a.delta ? b : a)) : null
  const largestDecline = withDelta.length ? withDelta.reduce((a, b) => (b.delta < a.delta ? b : a)) : null
  // Consistency: from the player's overall-score history variance (lower = steadier).
  const avgs = history.map((h) => avgOf(h, cats)).filter((v): v is number => v != null)
  let consistency: number | null = null
  if (avgs.length >= 2) {
    const m = avgs.reduce((a, b) => a + b, 0) / avgs.length
    const sd = Math.sqrt(avgs.reduce((a, b) => a + (b - m) ** 2, 0) / avgs.length)
    consistency = Math.max(0, Math.min(100, Math.round(100 - sd * 40)))
  }
  return {
    strongest,
    mostImproved: mostImproved && mostImproved.delta > 0 ? mostImproved : null,
    largestDecline: largestDecline && largestDecline.delta < 0 ? largestDecline : null,
    consistency,
  }
}

/** Has the parent been emailed this report, and have they opened it? See src/lib/report-status.ts. */
function ReportStatusLine({ review }: { review: Review }) {
  const parent = review.player?.parent
  const st = reportStatus({ emailed_at: review.emailed_at, viewed_at: review.viewed_at, parentEmail: parent?.email, parentName: parent?.full_name })
  return <ReportResendButton reviewId={review.id} sent={st.sent} seen={st.seen} canSend={st.canSend} who={(parent?.full_name || '').trim().split(/\s+/)[0] || 'the parent'} />
}

/* ── presentational atoms ── */

function Stars({ avg }: { avg: number }) {
  const full = Math.floor(avg)
  const half = avg - full >= 0.5
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${avg.toFixed(1)} out of 5`}>
      {[0, 1, 2, 3, 4].map((i) => (
        <svg key={i} className="w-4 h-4" viewBox="0 0 20 20" aria-hidden>
          <defs><linearGradient id={`h${i}`}><stop offset="50%" stopColor="#f5c518" /><stop offset="50%" stopColor="rgba(255,255,255,0.15)" /></linearGradient></defs>
          <path d="M10 1.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L10 15.9 4.8 17.6l1-5.8L1.5 7.7l5.9-.9z"
            fill={i < full ? '#f5c518' : i === full && half ? `url(#h${i})` : 'rgba(255,255,255,0.15)'} />
        </svg>
      ))}
    </span>
  )
}

function TrendArrow({ delta }: { delta: number | null }) {
  if (delta == null) return <span className="text-white/30">—</span>
  if (delta > 0) return <span className="text-emerald-400" title="Improved">↗</span>
  if (delta < 0) return <span className="text-rose-400" title="Declined">↘</span>
  return <span className="text-white/40" title="No change">→</span>
}

function DeltaText({ d }: { d: number | null }) {
  if (d == null) return <span className="text-white/40">—</span>
  if (d > 0) return <span className="text-emerald-400 font-semibold">↑ {d.toFixed(1)}</span>
  if (d < 0) return <span className="text-rose-400 font-semibold">↓ {Math.abs(d).toFixed(1)}</span>
  return <span className="text-white/40">— 0.0</span>
}

// Mini progress sparkline of overall scores (oldest → newest).
function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return null
  const W = 160, H = 40, pad = 4
  const min = Math.min(...values), max = Math.max(...values)
  const span = max - min || 1
  const pts = values.map((v, i) => {
    const x = pad + (i / (values.length - 1)) * (W - 2 * pad)
    const y = H - pad - ((v - min) / span) * (H - 2 * pad)
    return [x, y]
  })
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ')
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-10" aria-hidden>
      <path d={d} fill="none" stroke="#34d399" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      {pts.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r="2" fill="#34d399" />)}
    </svg>
  )
}

// Generic N-axis radar — this report (filled) vs last report (dashed).
function Radar({ rows }: { rows: CatRow[] }) {
  const N = rows.length
  if (N < 3) return null
  const cx = 130, cy = 125, R = 92
  const ang = (i: number) => (-90 + (i * 360) / N) * (Math.PI / 180)
  const pt = (i: number, val: number) => [cx + (val / 5) * R * Math.cos(ang(i)), cy + (val / 5) * R * Math.sin(ang(i))]
  const poly = (vals: (number | null)[]) =>
    vals.map((v, i) => { const [x, y] = pt(i, v ?? 0); return `${x.toFixed(1)},${y.toFixed(1)}` }).join(' ')
  return (
    <svg viewBox="-45 -5 350 260" className="w-full max-w-[360px] mx-auto" role="img" aria-label="Skill breakdown radar">
      {[1, 2, 3, 4, 5].map((ring) => (
        <polygon key={ring}
          points={rows.map((_, i) => { const [x, y] = pt(i, ring); return `${x.toFixed(1)},${y.toFixed(1)}` }).join(' ')}
          fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="1" />
      ))}
      {rows.map((_, i) => { const [x, y] = pt(i, 5); return <line key={i} x1={cx} y1={cy} x2={x} y2={y} stroke="rgba(255,255,255,0.08)" /> })}
      {rows.some((r) => r.last != null) && (
        <polygon points={poly(rows.map((r) => r.last))} fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="1.5" strokeDasharray="4 3" />
      )}
      <polygon points={poly(rows.map((r) => r.score))} fill="rgba(52,211,153,0.18)" stroke="#34d399" strokeWidth="2" />
      {rows.map((r, i) => {
        const [lx, ly] = pt(i, 6.05)
        return (
          <text key={i} x={lx} y={ly} fontSize="9" fill="rgba(255,255,255,0.6)"
            textAnchor={Math.abs(lx - cx) < 8 ? 'middle' : lx < cx ? 'end' : 'start'}>
            {r.label.length > 12 ? r.label.slice(0, 11) + '…' : r.label}
            <tspan x={lx} dy="10" fontSize="8" fill="#34d399" fontWeight="bold">{r.score}</tspan>
          </text>
        )
      })}
    </svg>
  )
}

function initials(name: string) {
  return (name || '').split(' ').filter(Boolean).slice(0, 2).map((s) => s[0]?.toUpperCase() || '').join('') || '—'
}
function fmt(d: string) {
  return new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

/* ── component ── */

export default function PlayerFirstReports({
  reviews,
  categories,
}: {
  reviews: Review[]
  categories: NormalizedCategory[]
}) {
  const groups = new Map<string, Review[]>()
  for (const r of reviews) {
    const pid = (r.player_id as string) || `${r.player?.first_name}-${r.player?.last_name}` || r.id
    const arr = groups.get(pid) ?? []
    arr.push(r)
    groups.set(pid, arr)
  }
  const cards = [...groups.values()]
    .map((list) => ({ latest: list[0], previous: list[1] ?? null, history: list, older: list.slice(1) }))
    .sort((a, b) => b.latest.review_date.localeCompare(a.latest.review_date))

  return (
    <div className="overflow-hidden rounded-[18px] border border-white/[0.06] bg-[#0f1a2b] shadow-[0_18px_40px_rgba(0,0,0,0.32)]" data-testid="reports-list">
      {cards.map(({ latest, previous, history, older }) => {
        const name = latest.player ? `${latest.player.first_name} ${latest.player.last_name}` : 'Unknown'
        const avg = avgOf(latest, categories)
        const prevAvg = previous ? avgOf(previous, categories) : null
        const overallDelta = avg != null && prevAvg != null ? Math.round((avg - prevAvg) * 10) / 10 : null
        const rows = categoryRows(latest, previous, categories)
        const top = rows.length ? rows.reduce((a, b) => (b.score > a.score ? b : a)) : null
        const focus = rows.length ? rows.reduce((a, b) => (b.score < a.score ? b : a)) : null
        const ins = insights(rows, history, categories)
        const sparkVals = [...history].reverse().map((h) => avgOf(h, categories)).filter((v): v is number => v != null)
        const photo = latest.player?.photo_url
        const position = latest.player?.position

        return (
          <section key={latest.id} className="border-t border-white/[0.05] first:border-t-0" data-testid="report-player">
            {/* ── SUMMARY ROW (always visible) ── */}
            <div className="grid gap-4 px-5 py-5 sm:px-6 lg:grid-cols-[minmax(0,1.4fr)_170px_minmax(0,1fr)] lg:items-center">
              {/* who */}
              <div className="flex min-w-0 items-center gap-4">
                {photo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={photo} alt="" className="h-12 w-12 shrink-0 rounded-xl border border-white/10 object-cover" />
                ) : (
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[#4ecde6]/30 bg-[#4ecde6]/15 font-display text-base font-bold text-[#4ecde6]">{initials(name)}</span>
                )}
                <div className="min-w-0">
                  <h3 className="flex flex-wrap items-center gap-2 font-display text-[17px] font-bold text-white">
                    <span className="truncate">{name}</span>
                    {[latest.player?.age_group, position].filter(Boolean).map((t) => <span key={t as string} className="rounded-md bg-[#1b2b44] px-1.5 py-0.5 font-sans text-[11px] font-semibold text-[#c4cfdf]">{t}</span>)}
                  </h3>
                  <p className="mt-0.5 text-[12.5px] text-[#8c9ab0]">{fmt(latest.review_date)}{latest.coach?.full_name ? ` · ${latest.coach.full_name}` : ''}{history.length > 1 ? ` · ${history.length} reports` : ''}</p>
                  <ReportStatusLine review={latest} />
                </div>
              </div>
              {/* score */}
              <div>
                {avg != null ? (
                  <>
                    <p className="font-display text-[28px] font-extrabold leading-none tabular-nums text-white">{avg.toFixed(1)}<span className="text-sm font-bold text-[#8c9ab0]"> / 5</span></p>
                    <div className="mt-1.5 flex items-center gap-2"><Stars avg={avg} /></div>
                    <p className="mt-1 text-[11.5px]">
                      {overallDelta == null ? <span className="text-[#8c9ab0]">First report</span>
                        : overallDelta > 0 ? <span className="font-semibold text-[#7fd4ab]">↑ {overallDelta.toFixed(1)} since last</span>
                        : overallDelta < 0 ? <span className="font-semibold text-[#f3a29d]">↓ {Math.abs(overallDelta).toFixed(1)} since last</span>
                        : <span className="text-[#8c9ab0]">Same as last</span>}
                    </p>
                  </>
                ) : <p className="text-[12.5px] text-[#8c9ab0]">Written feedback only, no scores</p>}
              </div>
              {/* strength + focus + trend */}
              <div className="flex flex-col gap-1.5">
                {top && <div className="flex items-center justify-between gap-3 rounded-[10px] bg-[#67c79a]/[0.08] px-3 py-2 text-[12.5px]"><span className="font-semibold text-[#7fd4ab]">Best at</span><span className="truncate font-bold text-white">{top.label} <span className="font-medium text-[#8c9ab0]">{top.score}/5</span></span></div>}
                {focus && focus !== top && <div className="flex items-center justify-between gap-3 rounded-[10px] bg-[#d8a95a]/[0.08] px-3 py-2 text-[12.5px]"><span className="font-semibold text-[#e2bc7a]">Work on</span><span className="truncate font-bold text-white">{focus.label} <span className="font-medium text-[#8c9ab0]">{focus.score}/5</span></span></div>}
                {sparkVals.length >= 2 && <div className="px-1"><Sparkline values={sparkVals} /></div>}
              </div>
            </div>

            {/* ── EXPANDABLE FULL BREAKDOWN ── */}
            <details className="group border-t border-white/[0.04]">
              <summary className="flex cursor-pointer list-none items-center gap-2 px-5 py-3 text-[12.5px] font-semibold text-[#4ecde6] hover:bg-white/[0.02] sm:px-6">
                <span className="transition-transform group-open:rotate-90">▸</span> <span className="group-open:hidden">Show full report</span><span className="hidden group-open:inline">Hide full report</span>
              </summary>

              {rows.length > 0 && <div className="px-5 sm:px-6 pb-6 grid gap-5 lg:grid-cols-[1fr_1fr]">
                {/* radar */}
                <div className="rounded-[14px] border border-white/[0.06] bg-[#0b1524] p-4">
                  <div className="flex items-center justify-between mb-1">
                    <h4 className="text-sm font-semibold text-white">Skill Breakdown</h4>
                    <span className="text-[10px] text-white/45">● This <span className="text-white/30">⌐ Last</span></span>
                  </div>
                  <Radar rows={rows} />
                </div>

                {/* category scores table + insights */}
                <div className="space-y-4">
                  <div className="rounded-[14px] border border-white/[0.06] bg-[#0b1524] p-4">
                    <div className="grid grid-cols-[1fr_auto_auto_auto] gap-x-3 text-[10px] uppercase tracking-wider text-white/40 pb-2 border-b border-white/[0.06]">
                      <span>Category</span><span className="text-right">This</span><span className="text-right">vs Last</span><span className="text-right">Trend</span>
                    </div>
                    {rows.map((r) => (
                      <div key={r.label} className="grid grid-cols-[1fr_auto_auto_auto] gap-x-3 items-center py-1.5 text-sm border-b border-white/[0.04] last:border-0">
                        <span className="text-white/80 truncate">{r.label}</span>
                        <span className="text-right font-semibold text-white tabular-nums">{r.score}<span className="text-white/30">/5</span></span>
                        <span className="text-right text-xs tabular-nums w-12"><DeltaText d={r.delta} /></span>
                        <span className="text-right"><TrendArrow delta={r.delta} /></span>
                      </div>
                    ))}
                  </div>
                  {/* development insights */}
                  <div className="grid grid-cols-2 gap-2">
                    {ins.strongest && <Insight label="Strongest" value={ins.strongest.label} tone="cyan" />}
                    {ins.mostImproved && <Insight label="Most Improved" value={`${ins.mostImproved.label} ↑${ins.mostImproved.delta!.toFixed(1)}`} tone="emerald" />}
                    {ins.largestDecline && <Insight label="Largest Decline" value={`${ins.largestDecline.label} ↓${Math.abs(ins.largestDecline.delta!).toFixed(1)}`} tone="rose" />}
                    {ins.consistency != null && <Insight label="Consistency" value={`${ins.consistency}%`} tone="muted" />}
                  </div>
                </div>
              </div>}

              {/* coach summary */}
              {(latest.strengths || latest.focus_next || latest.parent_summary) && (
                <div className="px-5 sm:px-6 pb-5 space-y-3">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {latest.strengths && <Panel title="Strengths" tone="emerald" body={latest.strengths} />}
                    {latest.focus_next && <Panel title="Areas to Improve" tone="amber" body={latest.focus_next} />}
                  </div>
                  {latest.parent_summary && <Panel title="Coach Summary" sub="shown on the parent portal" tone="cyan" body={latest.parent_summary} />}
                </div>
              )}

              {/* previous reports timeline */}
              {older.length > 0 && (
                <div className="px-5 sm:px-6 pb-6 border-t border-white/[0.06] pt-5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-white/50 mb-3">Previous reports ({older.length})</p>
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {older.map((h, i) => {
                      const hAvg = avgOf(h, categories)
                      const olderAvg = i + 1 < older.length ? avgOf(older[i + 1], categories) : null
                      const d = hAvg != null && olderAvg != null ? Math.round((hAvg - olderAvg) * 10) / 10 : null
                      const hr = categoryRows(h, older[i + 1] ?? null, categories)
                      const hTop = hr.length ? hr.reduce((a, b) => (b.score > a.score ? b : a)) : null
                      const hFocus = hr.length ? hr.reduce((a, b) => (b.score < a.score ? b : a)) : null
                      return (
                        <div key={h.id} className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] text-white/55">{fmt(h.review_date)}</span>
                            <span className="text-xs"><DeltaText d={d} /></span>
                          </div>
                          <p className="text-2xl font-extrabold text-white mt-0.5">{hAvg != null ? hAvg.toFixed(1) : '—'}<span className="text-xs text-white/30"> /5</span></p>
                          {hTop && <p className="text-[11px] text-emerald-300/80 mt-1"> {hTop.label}</p>}
                          {hFocus && <p className="text-[11px] text-amber-300/80">◎ {hFocus.label}</p>}
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}
            </details>
          </section>
        )
      })}
    </div>
  )
}

function Insight({ label, value, tone }: { label: string; value: string; tone: 'cyan' | 'emerald' | 'rose' | 'muted' }) {
  const t: Record<string, string> = {
    cyan: 'border-[#4ecde6]/25 bg-[#4ecde6]/[0.06] text-[#4ecde6]',
    emerald: 'border-emerald-500/25 bg-emerald-500/[0.06] text-emerald-300',
    rose: 'border-rose-500/25 bg-rose-500/[0.06] text-rose-300',
    muted: 'border-white/[0.08] bg-white/[0.03] text-white/70',
  }
  return (
    <div className={`rounded-xl border p-3 ${t[tone]}`}>
      <p className="text-[10px] uppercase tracking-wider opacity-70">{label}</p>
      <p className="text-sm font-bold mt-0.5 truncate">{value}</p>
    </div>
  )
}

function Panel({ title, sub, tone, body }: { title: string; sub?: string; tone: 'emerald' | 'amber' | 'cyan'; body: string }) {
  const t: Record<string, string> = {
    emerald: 'border-emerald-500/15 bg-emerald-500/[0.05] text-emerald-300/70',
    amber: 'border-amber-500/15 bg-amber-500/[0.05] text-amber-300/70',
    cyan: 'border-[#4ecde6]/20 bg-[#4ecde6]/[0.05] text-[#4ecde6]/70',
  }
  return (
    <div className={`rounded-xl border px-4 py-3 ${t[tone]}`}>
      <p className="text-[10px] uppercase tracking-wider font-semibold mb-1">{title}{sub && <span className="text-white/30 normal-case font-medium"> · {sub}</span>}</p>
      <p className="text-sm text-white/85 leading-relaxed">{body}</p>
    </div>
  )
}
