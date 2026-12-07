import { redirect } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { requireFeature } from '@/lib/features'
import ScoreBadge from '@/components/ScoreBadge'
import PremiumEmptyState, { PremiumCard, PremiumHeader, CapsLabel, LineIcon } from '../_premium/EmptyState'
import { SCORE_CATEGORIES } from '@/lib/types'
import { normalizeCategories, type ScoringCategory } from '@/lib/scoring-categories'
import ProgressTrend from './ProgressTrend'
import ParentProgressV2 from '@/components/progress/ParentProgressV2'
import { PARENT_PROGRESS_V2_ENABLED, PARENT_PROGRESS_V2_1B_ENABLED, buildChildJourney, type AttendanceRecord } from '@/lib/parent-progress-v2'

export default async function FeedbackPage({
  searchParams,
}: {
  searchParams: Promise<{ child?: string }>
}) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/auth/signin')
  await requireFeature('progress_reviews')

  // Get profile for org
  const { data: profile } = await supabase
    .from('profiles')
    .select('organisation_id')
    .eq('id', user.id)
    .single()
  const orgId = profile?.organisation_id || ''

  // Fetch custom scoring categories
  const { data: dbScoringCats } = await supabase
    .from('scoring_categories')
    .select('*')
    .eq('organisation_id', orgId)
    .eq('is_active', true)
    .order('sort_order', { ascending: true })
  const scoringCategories = normalizeCategories(dbScoringCats as ScoringCategory[] | null)

  // Get parent's children
  const { data: players } = await supabase
    .from('players')
    .select('id, first_name, last_name')
    .eq('parent_id', user.id)

  const playerIds = (players || []).map((p) => p.id)

  const { data: reviews } = await supabase
    .from('progress_reviews')
    .select(`
      *,
      player:players(first_name, last_name),
      coach:profiles!progress_reviews_coach_id_fkey(full_name)
    `)
    .in('player_id', playerIds.length > 0 ? playerIds : ['none'])
    .order('review_date', { ascending: false })

  // Group reviews by player for progress trends
  const reviewsByPlayer: Record<
    string,
    { name: string; reviews: typeof reviews }
  > = {}
  for (const r of reviews || []) {
    const pid = r.player_id
    const playerData = r.player as unknown as {
      first_name: string
      last_name: string
    }
    if (!reviewsByPlayer[pid]) {
      reviewsByPlayer[pid] = {
        name: `${playerData?.first_name} ${playerData?.last_name}`,
        reviews: [],
      }
    }
    reviewsByPlayer[pid].reviews!.push(r)
  }

  // ── Parent Progress 2.0 (Phase 1A) — child-first development journey. Built
  // entirely from the data already loaded above (players, reviews, categories);
  // no new queries. Flag OFF ⇒ this branch is skipped and the page below renders
  // byte-identical to current production. ──
  if (PARENT_PROGRESS_V2_ENABLED) {
    const sp = await searchParams

    // ── Phase 2B · Phase 1A — engagement strip data. One read-only attendance
    // SELECT, scoped to THIS parent's own children (playerIds derived from
    // players where parent_id = user.id) and additionally protected by RLS.
    // Only run when the 1B flag is on, so the OFF path adds no query and stays
    // byte-identical. present + session_date only; last 90 days. ──
    const attendanceByPlayer: Record<string, AttendanceRecord[]> = {}
    if (PARENT_PROGRESS_V2_1B_ENABLED && playerIds.length > 0) {
      const since90 = new Date()
      since90.setDate(since90.getDate() - 90)
      const { data: attendanceRows } = await supabase
        .from('attendance')
        .select('player_id, present, session_date')
        .in('player_id', playerIds)
        .gte('session_date', since90.toISOString().split('T')[0])
      for (const a of attendanceRows || []) {
        const pid = a.player_id as string
        if (!pid) continue
        ;(attendanceByPlayer[pid] ||= []).push({ present: a.present as boolean | null, session_date: a.session_date as string | null })
      }
    }

    const journeys = (players || []).map((p) =>
      buildChildJourney(
        p.id,
        p.first_name || '',
        reviewsByPlayer[p.id]?.reviews ?? [],
        scoringCategories,
        attendanceByPlayer[p.id] ?? [],
      ),
    )
    const selectedId =
      journeys.find((j) => j.playerId === sp?.child)?.playerId ?? journeys[0]?.playerId ?? ''
    return (
      <div className="bg-[#080e18] -m-6 lg:-m-8 p-4 sm:p-6 lg:p-8 min-h-screen text-white">
        <ParentProgressV2 journeys={journeys} selectedId={selectedId} />
      </div>
    )
  }

  const fmtUk = (d: string) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })

  return (
    <div className="bg-[#080e18] -m-6 lg:-m-8 p-4 sm:p-6 lg:p-8 min-h-screen text-white">
    <div className="mx-auto max-w-4xl space-y-5">
      <PremiumHeader
        title="Progress Feedback"
        subtitle="Reports from your child's coach, and how they are coming on over time."
      />

      {(reviews || []).length === 0 ? (
        <PremiumEmptyState
          icon="chart"
          title="No progress reports yet"
          message="Your coach will add a progress report after sessions. Each one will show here, with how your child is coming on over time."
          action={{ href: '/dashboard/schedule', label: 'View schedule' }}
          testId="progress-empty"
        />
      ) : (
        <>
          {/* Progress trends per child */}
          {Object.entries(reviewsByPlayer).map(([pid, data]) => (
            <PremiumCard key={pid} className="p-5 sm:p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <CapsLabel>Progress over time</CapsLabel>
                  <h2 className="mt-1 truncate text-lg font-bold text-white">{data.name}</h2>
                </div>
                <Link
                  href={`/dashboard/players/${pid}/report/print`}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.14] px-3 py-2 text-xs font-semibold text-white/85 transition hover:border-white/30 hover:text-white"
                >
                  <LineIcon name="download" className="h-3.5 w-3.5 text-[#4ecde6]" strokeWidth={2} />
                  Download Report
                </Link>
              </div>
              <ProgressTrend
                reviews={(data.reviews || []).map((r) => {
                  const row: Record<string, unknown> & { review_date: string } = { review_date: r.review_date }
                  const jsonScores = (r as Record<string, unknown>).scores as Record<string, number> | null
                  for (const cat of scoringCategories) {
                    row[cat.key] = jsonScores?.[cat.key] ?? (r as Record<string, unknown>)[cat.key] as number
                  }
                  return row
                })}
                scoringCategories={scoringCategories}
              />
            </PremiumCard>
          ))}

          {/* Individual reviews */}
          <h2 className="pt-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-white/40">All Reviews</h2>
          <div className="space-y-4">
            {(reviews || []).map((review) => (
              <PremiumCard key={review.id} className="p-5 sm:p-6" glow={false}>
                <div className="space-y-4">
                  <div>
                    <h3 className="text-lg font-bold text-white">
                      {`${(review.player as unknown as { first_name: string; last_name: string })?.first_name} ${(review.player as unknown as { first_name: string; last_name: string })?.last_name}`}
                    </h3>
                    <p className="mt-0.5 flex flex-wrap gap-x-3 text-[13px] text-white/50">
                      <span>
                        Reviewed by{' '}
                        {
                          (review.coach as unknown as { full_name: string })
                            ?.full_name
                        }
                      </span>
                      <span>{fmtUk(review.review_date)}</span>
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
                    {scoringCategories.map((cat) => {
                      const jsonScores = (review as Record<string, unknown>).scores as Record<string, number> | null
                      const score = jsonScores?.[cat.key] ?? (review as Record<string, unknown>)[cat.key] as number
                      return (
                        <div
                          key={cat.key}
                          className="flex flex-col items-center gap-1.5 rounded-xl border border-white/[0.06] bg-white/[0.025] p-2.5"
                        >
                          <ScoreBadge score={score} />
                          <span className="text-center text-[10px] font-semibold uppercase tracking-[0.1em] text-white/45">
                            {cat.label}
                          </span>
                        </div>
                      )
                    })}
                  </div>

                  {(review.strengths || review.focus_next) && (
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      {review.strengths && (
                        <div className="rounded-xl border border-white/[0.06] bg-white/[0.025] p-3.5">
                          <h3 className="text-[10px] font-semibold uppercase tracking-[0.12em] text-white/40">Strengths</h3>
                          <p className="mt-1.5 text-[13px] leading-snug text-white/80">
                            {review.strengths}
                          </p>
                        </div>
                      )}
                      {review.focus_next && (
                        <div className="rounded-xl border border-white/[0.06] bg-white/[0.025] p-3.5">
                          <h3 className="text-[10px] font-semibold uppercase tracking-[0.12em] text-white/40">Focus Next</h3>
                          <p className="mt-1.5 text-[13px] leading-snug text-white/80">
                            {review.focus_next}
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                  {review.parent_summary && (
                    <div className="rounded-2xl border border-[#4ecde6]/20 bg-[#4ecde6]/[0.06] p-4">
                      <h3 className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#4ecde6]/90">
                        Coach Summary
                      </h3>
                      <p className="mt-1.5 text-sm leading-relaxed text-white/85">{review.parent_summary}</p>
                    </div>
                  )}
                </div>
              </PremiumCard>
            ))}
          </div>
        </>
      )}
    </div>
    </div>
  )
}
