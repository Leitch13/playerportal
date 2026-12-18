import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { SCORE_CATEGORIES } from '@/lib/types'
import { normalizeCategories, type ScoringCategory } from '@/lib/scoring-categories'
import PlayerAvatar from '@/components/PlayerAvatar'
import ReportActions from './ReportActions'
import ReportViewedPing from '@/components/reports/ReportViewedPing'
import { REPORT_VIEWED_TRACKING_ENABLED } from '@/lib/report-visibility'
import ReportPremiumTop from '@/components/reports/ReportPremiumTop'
import { REPORTS_PREMIUM_ENABLED, computeVerdict, trendHeadline, skillDeltas } from '@/lib/report-premium'

// Inline SVG radar chart for print-friendliness (no client JS needed)
function PrintRadarChart({ scores }: { scores: { label: string; value: number }[] }) {
  const size = 280
  const center = size / 2
  const maxRadius = 110
  const levels = [1, 2, 3, 4, 5]
  const angleStep = (2 * Math.PI) / scores.length
  const startAngle = -Math.PI / 2

  function polarToXY(angle: number, radius: number) {
    return {
      x: center + radius * Math.cos(angle),
      y: center + radius * Math.sin(angle),
    }
  }

  function getPolygonPoints(values: number[]) {
    return values
      .map((v, i) => {
        const angle = startAngle + i * angleStep
        const r = (v / 5) * maxRadius
        const { x, y } = polarToXY(angle, r)
        return `${x},${y}`
      })
      .join(' ')
  }

  function getGridPoints(level: number) {
    const r = (level / 5) * maxRadius
    return scores
      .map((_, i) => {
        const angle = startAngle + i * angleStep
        const { x, y } = polarToXY(angle, r)
        return `${x},${y}`
      })
      .join(' ')
  }

  const dataPoints = getPolygonPoints(scores.map((s) => s.value))

  return (
    <div className="flex items-center justify-center">
      <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} className="max-w-full h-auto">
        {levels.map((level) => (
          <polygon
            key={level}
            points={getGridPoints(level)}
            fill="none"
            stroke="#94a3b8"
            strokeWidth={level === 5 ? 1.5 : 0.5}
            opacity={level === 5 ? 0.6 : 0.3}
          />
        ))}
        {scores.map((_, i) => {
          const angle = startAngle + i * angleStep
          const { x, y } = polarToXY(angle, maxRadius)
          return (
            <line
              key={i}
              x1={center}
              y1={center}
              x2={x}
              y2={y}
              stroke="#94a3b8"
              strokeWidth={0.5}
              opacity={0.4}
            />
          )
        })}
        <polygon
          points={dataPoints}
          fill="rgba(78, 205, 230, 0.2)"
          stroke="rgba(78, 205, 230, 0.8)"
          strokeWidth={2}
        />
        {scores.map((s, i) => {
          const angle = startAngle + i * angleStep
          const r = (s.value / 5) * maxRadius
          const { x, y } = polarToXY(angle, r)
          return (
            <circle
              key={i}
              cx={x}
              cy={y}
              r={4}
              fill="rgba(78, 205, 230, 1)"
              stroke="white"
              strokeWidth={1.5}
            />
          )
        })}
        {scores.map((s, i) => {
          const angle = startAngle + i * angleStep
          const labelR = maxRadius + 22
          const { x, y } = polarToXY(angle, labelR)
          let textAnchor: 'start' | 'middle' | 'end' = 'middle'
          if (Math.cos(angle) > 0.3) textAnchor = 'start'
          else if (Math.cos(angle) < -0.3) textAnchor = 'end'
          return (
            <text
              key={i}
              x={x}
              y={y}
              textAnchor={textAnchor}
              dominantBaseline="central"
              fill="#64748b"
              style={{ fontSize: '10px' }}
            >
              {s.label}
            </text>
          )
        })}
        {levels.map((level) => {
          const r = (level / 5) * maxRadius
          return (
            <text
              key={level}
              x={center + 6}
              y={center - r - 2}
              fill="#94a3b8"
              style={{ fontSize: '8px' }}
              opacity={0.5}
            >
              {level}
            </text>
          )
        })}
      </svg>
    </div>
  )
}

/**
 * Inline SVG line chart showing average score over time across past reviews.
 * Print-friendly (no client JS needed), oldest review on the left, newest on the right.
 * If there's only one review, falls back to a "needs another review to plot a trend" message.
 */
function ProgressOverTimeChart({
  reviewPoints,
}: {
  reviewPoints: { date: string; average: number }[]
}) {
  if (reviewPoints.length < 2) {
    return (
      <div className="text-sm text-[#93a2ba] text-center py-6 px-4 border border-dashed border-[#1d2c42] rounded-lg">
        A second progress review will unlock the improvement trend chart.
      </div>
    )
  }

  const width = 560
  const height = 200
  const padding = { top: 20, right: 30, bottom: 40, left: 36 }
  const innerW = width - padding.left - padding.right
  const innerH = height - padding.top - padding.bottom

  const values = reviewPoints.map((p) => p.average)
  const minVal = 1
  const maxVal = 5

  const points = reviewPoints.map((p, i) => {
    const x = padding.left + (i / (reviewPoints.length - 1)) * innerW
    const y = padding.top + innerH - ((p.average - minVal) / (maxVal - minVal)) * innerH
    return { x, y, ...p }
  })

  // Path between dots
  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ')

  // Subtle area fill underneath the line
  const areaPath =
    points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ') +
    ` L ${points[points.length - 1].x} ${padding.top + innerH}` +
    ` L ${points[0].x} ${padding.top + innerH} Z`

  const trend = values[values.length - 1] - values[0]
  const trendLabel =
    trend > 0.25
      ? `+${trend.toFixed(1)} since first review`
      : trend < -0.25
      ? `${trend.toFixed(1)} since first review`
      : 'Steady performance'
  const trendColor = trend > 0.25 ? '#10b981' : trend < -0.25 ? '#ef4444' : '#64748b'

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs text-[#93a2ba]">Average score per review</span>
        <span className="text-xs font-semibold" style={{ color: trendColor }}>
          {trend > 0.25 ? '↗' : trend < -0.25 ? '↘' : '→'} {trendLabel}
        </span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} width="100%" className="max-w-full h-auto">
        {/* Gradient for area fill */}
        <defs>
          <linearGradient id="progress-gradient" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="rgba(78, 205, 230, 0.4)" />
            <stop offset="100%" stopColor="rgba(78, 205, 230, 0)" />
          </linearGradient>
        </defs>

        {/* Horizontal grid + Y-axis labels at 1, 2, 3, 4, 5 */}
        {[1, 2, 3, 4, 5].map((v) => {
          const y = padding.top + innerH - ((v - minVal) / (maxVal - minVal)) * innerH
          return (
            <g key={v}>
              <line
                x1={padding.left}
                y1={y}
                x2={padding.left + innerW}
                y2={y}
                stroke="#e2e8f0"
                strokeWidth={0.5}
                strokeDasharray={v === 3 ? '0' : '2,3'}
                opacity={0.6}
              />
              <text
                x={padding.left - 8}
                y={y}
                textAnchor="end"
                dominantBaseline="central"
                fill="#94a3b8"
                style={{ fontSize: '10px' }}
              >
                {v}
              </text>
            </g>
          )
        })}

        {/* Area fill */}
        <path d={areaPath} fill="url(#progress-gradient)" />

        {/* Trend line */}
        <path d={linePath} fill="none" stroke="rgba(78, 205, 230, 1)" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />

        {/* Data points + value labels */}
        {points.map((p, i) => (
          <g key={i}>
            <circle cx={p.x} cy={p.y} r={5} fill="white" stroke="rgba(78, 205, 230, 1)" strokeWidth={2} />
            <text
              x={p.x}
              y={p.y - 12}
              textAnchor="middle"
              fill="#475569"
              style={{ fontSize: '10px', fontWeight: 600 }}
            >
              {p.average.toFixed(1)}
            </text>
            <text
              x={p.x}
              y={padding.top + innerH + 16}
              textAnchor="middle"
              fill="#94a3b8"
              style={{ fontSize: '9px' }}
            >
              {new Date(p.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
            </text>
          </g>
        ))}
      </svg>
    </div>
  )
}

function OverallRating({ average }: { average: number }) {
  const fullStars = Math.floor(average)
  const hasHalf = average - fullStars >= 0.25 && average - fullStars < 0.75
  const emptyStars = 5 - fullStars - (hasHalf ? 1 : 0)

  return (
    <div className="flex items-center gap-3">
      <span className="text-4xl font-bold text-accent">{average.toFixed(1)}</span>
      <div className="flex items-center gap-0.5">
        {Array.from({ length: fullStars }).map((_, i) => (
          <svg key={`full-${i}`} className="w-6 h-6 text-amber-400" fill="currentColor" viewBox="0 0 20 20">
            <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
          </svg>
        ))}
        {hasHalf && (
          <svg className="w-6 h-6 text-amber-400" viewBox="0 0 20 20">
            <defs>
              <linearGradient id="half-star">
                <stop offset="50%" stopColor="currentColor" />
                <stop offset="50%" stopColor="#e2e8f0" />
              </linearGradient>
            </defs>
            <path fill="url(#half-star)" d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
          </svg>
        )}
        {Array.from({ length: emptyStars }).map((_, i) => (
          <svg key={`empty-${i}`} className="w-6 h-6 text-[#eef2f9]" fill="currentColor" viewBox="0 0 20 20">
            <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
          </svg>
        ))}
      </div>
      <span className="text-sm text-[#93a2ba]">/ 5.0</span>
    </div>
  )
}

export default async function PlayerReportPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/auth/signin')

  const { data: profile } = await supabase
    .from('profiles')
    .select('role, organisation_id')
    .eq('id', user.id)
    .single()

  const role = profile?.role || 'parent'
  const orgId = profile?.organisation_id || ''

  // Fetch player
  const { data: player } = await supabase
    .from('players')
    .select('*')
    .eq('id', id)
    .single()

  if (!player) redirect('/dashboard/players')

  // Access check: parent must own the player OR user must be admin/coach in same org
  if (role === 'parent' && player.parent_id !== user.id) {
    redirect('/dashboard/children')
  }
  if ((role === 'admin' || role === 'coach') && player.organisation_id !== orgId) {
    redirect('/dashboard/players')
  }

  // Fetch custom scoring categories for this org
  const { data: dbScoringCategories } = await supabase
    .from('scoring_categories')
    .select('*')
    .eq('organisation_id', orgId)
    .eq('is_active', true)
    .order('sort_order', { ascending: true })
  const scoringCategories = normalizeCategories(dbScoringCategories as ScoringCategory[] | null)

  // Fetch organisation for header
  const { data: organisation } = await supabase
    .from('organisations')
    .select('name, logo_url')
    .eq('id', orgId)
    .single()

  // Fetch reviews (all for the report, not just 5)
  const { data: reviews } = await supabase
    .from('progress_reviews')
    .select('*, coach:profiles!progress_reviews_coach_id_fkey(full_name)')
    .eq('player_id', id)
    .order('review_date', { ascending: false })
    .limit(10)

  // Fetch all attendance for stats
  const { data: allAttendance } = await supabase
    .from('attendance')
    .select('id, present, session_date, group:training_groups(name)')
    .eq('player_id', id)
    .order('session_date', { ascending: false })

  // Fetch enrolments
  const { data: enrolments } = await supabase
    .from('enrolments')
    .select('id, status, group:training_groups(name)')
    .eq('player_id', id)
    .eq('status', 'active')

  // Fetch achievements
  const { data: achievements } = await supabase
    .from('player_achievements')
    .select('id, awarded_at, achievement:achievements(name, emoji, description)')
    .eq('player_id', id)
    .order('awarded_at', { ascending: false })
    .limit(10)

  // Fetch session notes that mention this player
  const { data: sessionNotes } = await supabase
    .from('session_notes')
    .select('id, session_date, title, notes, players_of_note, group:training_groups(name)')
    .ilike('players_of_note', '%' + player.first_name + '%')
    .order('session_date', { ascending: false })
    .limit(5)

  // === Compute stats ===
  const attendance = allAttendance || []
  const totalSessions = attendance.length
  const presentCount = attendance.filter((a) => a.present).length
  const attendanceRate = totalSessions > 0 ? Math.round((presentCount / totalSessions) * 100) : 0

  // Attendance streak
  const sortedAttendance = [...attendance].sort(
    (a, b) => new Date(b.session_date).getTime() - new Date(a.session_date).getTime()
  )
  let currentStreak = 0
  for (const a of sortedAttendance) {
    if (a.present) currentStreak++
    else break
  }
  let bestStreak = 0
  let tempStreak = 0
  for (const a of sortedAttendance) {
    if (a.present) {
      tempStreak++
      if (tempStreak > bestStreak) bestStreak = tempStreak
    } else {
      tempStreak = 0
    }
  }

  // Latest review + radar scores
  const latestReview = (reviews || [])[0]
  const latestJsonScores = latestReview ? (latestReview as Record<string, unknown>).scores as Record<string, number> | null : null

  // Per-class-type scoring: with different class types each having different categories,
  // we filter the org's full category list down to only ones this player has actually
  // been scored on. Prevents Soccer Tots kids showing empty "Tactical IQ" bars etc.
  const LEGACY_KEYS = ['attitude', 'effort', 'technical_quality', 'game_understanding', 'confidence', 'physical_movement']
  const playerScoredKeys = new Set<string>()
  for (const review of reviews || []) {
    const r = review as Record<string, unknown>
    const rs = r.scores as Record<string, number> | null | undefined
    if (rs) Object.keys(rs).forEach((k) => playerScoredKeys.add(k))
    for (const k of LEGACY_KEYS) {
      if (r[k] != null) playerScoredKeys.add(k)
    }
  }
  const playerCategories = scoringCategories.length === 0
    ? scoringCategories
    : scoringCategories.filter((c) => playerScoredKeys.has(c.key))
  // If no matches (legacy data with no DB categories, etc.), fall back to all
  const displayCategories = playerCategories.length > 0 ? playerCategories : scoringCategories

  const radarScores = latestReview
    ? displayCategories.map((cat) => ({
        label: cat.label,
        value: (latestJsonScores?.[cat.key] ?? (latestReview[cat.key as keyof typeof latestReview] as number)) || 0,
      }))
    : []

  // Overall average from latest review — only over categories the player has been scored on
  const overallAverage = latestReview && displayCategories.length > 0
    ? displayCategories.reduce((sum, cat) => sum + ((latestJsonScores?.[cat.key] ?? (latestReview[cat.key as keyof typeof latestReview] as number)) || 0), 0) /
      displayCategories.length
    : 0

  // Progress over time — average score per review, oldest first for left-to-right chart
  const reviewsOldestFirst = [...(reviews || [])].reverse()
  const progressOverTime = reviewsOldestFirst
    .map((r) => {
      const rec = r as Record<string, unknown>
      const jsonScores = rec.scores as Record<string, number> | null | undefined
      const scoredCats = displayCategories.length > 0 ? displayCategories : scoringCategories
      const valid: number[] = []
      for (const cat of scoredCats) {
        const v = jsonScores?.[cat.key] ?? (rec[cat.key] as number | undefined)
        if (typeof v === 'number' && v > 0) valid.push(v)
      }
      if (valid.length === 0) return null
      const avg = valid.reduce((a, b) => a + b, 0) / valid.length
      return { date: r.review_date as string, average: avg }
    })
    .filter((p): p is { date: string; average: number } => p !== null)

  // Areas of strength (score >= 4) and areas to develop (score <= 2) from latest review
  const strengths: string[] = []
  const areasToImprove: string[] = []
  if (latestReview) {
    for (const cat of displayCategories) {
      const score = (latestJsonScores?.[cat.key] ?? (latestReview[cat.key as keyof typeof latestReview] as number)) || 0
      if (score >= 4) strengths.push(cat.label)
      if (score <= 2) areasToImprove.push(cat.label)
    }
  }

  // Groups list
  const groupNames = (enrolments || [])
    .map((e) => {
      const enr = e as unknown as { group: { name: string } | null }
      return enr.group?.name
    })
    .filter(Boolean)

  const reportDate = new Date().toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })

  // Slice B — viewed tracking. Only the owning parent's open records a view;
  // staff see an indicator on the latest review (the one the notification points to).
  const isParentOwner = role === 'parent' && player.parent_id === user.id
  const isStaffViewer = role === 'admin' || role === 'coach'
  const latestReviewViewedAt = (latestReview as Record<string, unknown> | undefined)?.viewed_at as string | undefined

  // Phase 1A — Premium Top (display-only, flag-gated). Derived entirely from
  // data already fetched above: progressOverTime, latestReview, reviews[1],
  // displayCategories, overallAverage, player.first_name. No new queries.
  const premiumVerdict = computeVerdict(progressOverTime)
  const premiumHeadline = trendHeadline(progressOverTime, player.first_name)
  const prevReview = (reviews || [])[1] as Record<string, unknown> | undefined
  const premiumDeltas = skillDeltas(latestReview as Record<string, unknown> | undefined, prevReview, displayCategories)
  const premiumCoachQuote = (latestReview as Record<string, unknown> | undefined)?.parent_summary as string | undefined
  const premiumCoachName = (latestReview as unknown as { coach?: { full_name?: string } } | undefined)?.coach?.full_name

  return (
    <div className="max-w-3xl mx-auto">
      {REPORT_VIEWED_TRACKING_ENABLED && isParentOwner && <ReportViewedPing playerId={id} />}
      <ReportActions playerId={id} />

      {/* === PRINTABLE REPORT === */}
      <div className="bg-[#0b1220] rounded-xl border border-[#1d2c42] print:border-0 print:rounded-none print:shadow-none [print-color-adjust:exact] [-webkit-print-color-adjust:exact]">
        {/* Report Header */}
        <div className="border-b border-[#1d2c42] px-8 py-6 flex items-center justify-between">
          <div className="flex items-center gap-4">
            {organisation?.logo_url ? (
              <img
                src={organisation.logo_url}
                alt={organisation.name || 'Academy'}
                className="w-12 h-12 object-contain rounded"
              />
            ) : (
              <div className="w-12 h-12 rounded bg-accent/10 flex items-center justify-center">
                <svg className="w-6 h-6 text-accent" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                </svg>
              </div>
            )}
            <div>
              <h1 className="text-xl font-bold text-[#eef2f9]">{organisation?.name || 'Academy'}</h1>
              <p className="text-sm text-[#93a2ba]">Player Progress Report</p>
            </div>
          </div>
          <div className="text-right text-sm text-[#93a2ba]">
            <p>{reportDate}</p>
            {REPORT_VIEWED_TRACKING_ENABLED && isStaffViewer && latestReview && (
              <p className={`mt-1 text-xs print:hidden ${latestReviewViewedAt ? 'text-emerald-600' : 'text-[#93a2ba]'}`}>
                {latestReviewViewedAt
                  ? `Parent viewed  ${new Date(latestReviewViewedAt).toLocaleDateString('en-GB')}`
                  : 'Not yet viewed'}
              </p>
            )}
          </div>
        </div>

        {/* Player Info */}
        <div className="px-8 py-6 border-b border-[#1d2c42] flex items-center gap-5">
          <PlayerAvatar
            photoUrl={player.photo_url}
            firstName={player.first_name}
            lastName={player.last_name}
            size="lg"
          />
          <div className="flex-1">
            <h2 className="text-2xl font-bold text-[#eef2f9]">
              {player.first_name} {player.last_name}
            </h2>
            <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1 text-sm text-[#93a2ba]">
              {player.age_group && <span>Age Group: <strong className="text-[#eef2f9]">{player.age_group}</strong></span>}
              {player.position && <span>Position: <strong className="text-[#eef2f9]">{player.position}</strong></span>}
              {player.date_of_birth && (
                <span>DOB: <strong className="text-[#eef2f9]">{new Date(player.date_of_birth).toLocaleDateString('en-GB')}</strong></span>
              )}
            </div>
            {groupNames.length > 0 && (
              <div className="flex flex-wrap gap-2 mt-2">
                {groupNames.map((name, i) => (
                  <span key={i} className="px-2 py-0.5 rounded-full text-xs bg-accent/10 text-accent font-medium">
                    {name}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Phase 1A — Premium Top (journey-first: verdict + coach quote + what's changed, above the radar). Flag-gated; OFF ⇒ not rendered. */}
        {REPORTS_PREMIUM_ENABLED && latestReview && (
          <ReportPremiumTop
            firstName={player.first_name}
            verdict={premiumVerdict}
            headline={premiumHeadline}
            rating={overallAverage}
            coachQuote={premiumCoachQuote}
            coachName={premiumCoachName}
            deltas={premiumDeltas}
            hasPrevReview={!!prevReview}
          />
        )}

        {/* Overall Rating — hidden when Premium Top is on (the verdict hero carries the rating). */}
        {latestReview && !REPORTS_PREMIUM_ENABLED && (
          <div className="px-8 py-6 border-b border-[#1d2c42]">
            <h3 className="text-sm font-semibold text-[#93a2ba] uppercase tracking-wide mb-3">Overall Rating</h3>
            <OverallRating average={overallAverage} />
            <p className="text-xs text-[#93a2ba] mt-2">
              Based on latest review ({new Date(latestReview.review_date).toLocaleDateString('en-GB')})
            </p>
          </div>
        )}

        {/* Skills Radar + Score Breakdown */}
        {radarScores.length > 0 && (
          <div className="px-8 py-6 border-b border-[#1d2c42]">
            <h3 className="text-sm font-semibold text-[#93a2ba] uppercase tracking-wide mb-4">Skills Assessment</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 items-center">
              <PrintRadarChart scores={radarScores} />
              <div className="space-y-3">
                {radarScores.map((s) => (
                  <div key={s.label} className="flex items-center gap-3">
                    <span className="text-sm text-[#eef2f9] w-36 truncate">{s.label}</span>
                    <div className="flex-1 h-2.5 bg-[#142236] rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${(s.value / 5) * 100}%`,
                          backgroundColor: s.value >= 4 ? '#4ecde6' : s.value >= 3 ? '#f59e0b' : '#ef4444',
                        }}
                      />
                    </div>
                    <span className="text-sm font-semibold w-6 text-right text-[#eef2f9]">{s.value}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Progress Over Time */}
        {progressOverTime.length > 0 && (
          <div className="px-8 py-6 border-b border-[#1d2c42]">
            <h3 className="text-sm font-semibold text-[#93a2ba] uppercase tracking-wide mb-4">
              Progress Over Time
            </h3>
            <ProgressOverTimeChart reviewPoints={progressOverTime} />
          </div>
        )}

        {/* Attendance Summary */}
        <div className="px-8 py-6 border-b border-[#1d2c42]">
          <h3 className="text-sm font-semibold text-[#93a2ba] uppercase tracking-wide mb-4">Attendance Summary</h3>
          {totalSessions > 0 ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="text-center p-3 rounded-lg bg-[#0f1a2b]">
                <div className="text-2xl font-bold text-[#eef2f9]">{totalSessions}</div>
                <div className="text-xs text-[#93a2ba] mt-0.5">Total Sessions</div>
              </div>
              <div className="text-center p-3 rounded-lg bg-[#0f1a2b]">
                <div className="text-2xl font-bold text-accent">{presentCount}</div>
                <div className="text-xs text-[#93a2ba] mt-0.5">Present</div>
              </div>
              <div className="text-center p-3 rounded-lg bg-[#0f1a2b]">
                <div className="text-2xl font-bold" style={{ color: attendanceRate >= 80 ? '#4ecde6' : attendanceRate >= 60 ? '#f59e0b' : '#ef4444' }}>
                  {attendanceRate}%
                </div>
                <div className="text-xs text-[#93a2ba] mt-0.5">Attendance Rate</div>
              </div>
              <div className="text-center p-3 rounded-lg bg-[#0f1a2b]">
                <div className="text-2xl font-bold text-[#eef2f9]">{currentStreak}</div>
                <div className="text-xs text-[#93a2ba] mt-0.5">Current Streak</div>
              </div>
            </div>
          ) : (
            <p className="text-sm text-[#93a2ba]">No attendance records yet.</p>
          )}
        </div>

        {/* Areas of Strength & Development */}
        {latestReview && (strengths.length > 0 || areasToImprove.length > 0) && (
          <div className="px-8 py-6 border-b border-[#1d2c42] grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div>
              <h3 className="text-sm font-semibold text-[#93a2ba] uppercase tracking-wide mb-3">Areas of Strength</h3>
              {strengths.length > 0 ? (
                <ul className="space-y-2">
                  {strengths.map((s) => (
                    <li key={s} className="flex items-center gap-2 text-sm">
                      <span className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center text-xs flex-shrink-0">
                        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
                      </span>
                      {s}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-[#93a2ba]">Keep working hard!</p>
              )}
            </div>
            <div>
              <h3 className="text-sm font-semibold text-[#93a2ba] uppercase tracking-wide mb-3">Areas to Develop</h3>
              {areasToImprove.length > 0 ? (
                <ul className="space-y-2">
                  {areasToImprove.map((s) => (
                    <li key={s} className="flex items-center gap-2 text-sm">
                      <span className="w-5 h-5 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center text-xs flex-shrink-0">
                        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" /></svg>
                      </span>
                      {s}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-[#93a2ba]">All areas performing well.</p>
              )}
            </div>
          </div>
        )}

        {/* Achievements */}
        {(achievements || []).length > 0 && (
          <div className="px-8 py-6 border-b border-[#1d2c42]">
            <h3 className="text-sm font-semibold text-[#93a2ba] uppercase tracking-wide mb-4">Achievements</h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {(achievements || []).map((ach) => {
                const achievement = ach.achievement as unknown as { name: string; emoji: string; description: string } | null
                if (!achievement) return null
                return (
                  <div
                    key={ach.id}
                    className="flex items-center gap-3 p-3 rounded-lg border border-[#1d2c42]"
                  >
                    <span className="text-2xl flex-shrink-0">{achievement.emoji}</span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#eef2f9] truncate">{achievement.name}</p>
                      <p className="text-xs text-[#93a2ba]">
                        {new Date(ach.awarded_at).toLocaleDateString('en-GB')}
                      </p>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* Coach Notes / Reviews */}
        {(reviews || []).length > 0 && (
          <div className="px-8 py-6 border-b border-[#1d2c42]">
            <h3 className="text-sm font-semibold text-[#93a2ba] uppercase tracking-wide mb-4">Coach Feedback</h3>
            <div className="space-y-4">
              {(reviews || []).slice(0, 3).map((r) => (
                <div key={r.id} className="border border-[#1d2c42] rounded-lg p-4">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm font-medium text-[#eef2f9]">
                      {(r.coach as unknown as { full_name: string })?.full_name || 'Coach'}
                    </span>
                    <span className="text-xs text-[#93a2ba]">
                      {new Date(r.review_date).toLocaleDateString('en-GB')}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2 mb-3">
                    {displayCategories.map((cat) => {
                      const jsonScores = (r as Record<string, unknown>).scores as Record<string, number> | null
                      const score = jsonScores?.[cat.key] ?? (r as Record<string, unknown>)[cat.key] as number
                      if (score == null) return null
                      return (
                        <span
                          key={cat.key}
                          className={`score-${score} inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium`}
                        >
                          {cat.label}: {score || '-'}
                        </span>
                      )
                    })}
                  </div>
                  {r.strengths && (
                    <p className="text-sm mb-1">
                      <span className="font-medium text-emerald-600">Strengths:</span> {r.strengths}
                    </p>
                  )}
                  {r.focus_next && (
                    <p className="text-sm mb-1">
                      <span className="font-medium text-amber-600">Focus Areas:</span> {r.focus_next}
                    </p>
                  )}
                  {r.parent_summary && (
                    <p className="text-sm bg-[#0f1a2b] rounded-lg p-3 mt-2 text-[#93a2ba] italic">
                      {r.parent_summary}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Session Notes */}
        {(sessionNotes || []).length > 0 && (
          <div className="px-8 py-6 border-b border-[#1d2c42]">
            <h3 className="text-sm font-semibold text-[#93a2ba] uppercase tracking-wide mb-4">Session Notes</h3>
            <div className="space-y-3">
              {(sessionNotes || []).map((note) => (
                <div key={note.id} className="flex gap-3 text-sm">
                  <div className="flex-shrink-0 text-xs text-[#93a2ba] w-20 pt-0.5">
                    {new Date(note.session_date).toLocaleDateString('en-GB')}
                  </div>
                  <div className="flex-1">
                    <p className="font-medium text-[#eef2f9]">
                      {note.title || 'Session Note'}
                      {(note.group as unknown as { name: string })?.name && (
                        <span className="font-normal text-[#93a2ba]"> &mdash; {(note.group as unknown as { name: string }).name}</span>
                      )}
                    </p>
                    <p className="text-[#93a2ba] mt-0.5 line-clamp-2">{note.notes}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="px-8 py-4 text-center text-xs text-[#93a2ba]">
          <p>Generated by Player Portal &middot; {reportDate}</p>
          <p className="mt-0.5">This report is based on data available at the time of generation.</p>
        </div>
      </div>
    </div>
  )
}
