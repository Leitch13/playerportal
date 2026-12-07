import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { requireFeature } from '@/lib/features'
import RecurringRevenueCard from './RecurringRevenueCard'
import { ColumnChart, TrendChart, MeterRow, heatCyan, heatText } from './AnalyticsCharts'
import { oneToOneByMonth, type OneToOneCharge } from '@/lib/analytics-revenue'
import { loadOneToOneMoney, loadOneToOneActivity, summarise } from '@/lib/one-to-one/money-report'
import { adminClient } from '@/lib/one-to-one/db'
import { todayLondon, monthStart, monthEnd } from '@/lib/one-to-one/time'
import Link from 'next/link'

export default async function AnalyticsPage() {
  const supabase = await createClient()
  const { data: role } = await supabase.rpc('get_my_role')
  if (role !== 'admin') redirect('/dashboard')
  await requireFeature('analytics')

  const { data: orgId } = await supabase.rpc('get_my_org')

  // ── Revenue by month (last 6 months) ──
  const sixMonthsAgo = new Date()
  sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6)
  const { data: payments } = await supabase
    .from('payments')
    .select('amount, created_at, status')
    .eq('organisation_id', orgId)
    .gte('created_at', sixMonthsAgo.toISOString())

  const revenueByMonth = new Map<string, number>()
  for (let i = 5; i >= 0; i--) {
    const d = new Date()
    d.setMonth(d.getMonth() - i)
    const key = d.toLocaleString('en-GB', { month: 'short', year: '2-digit' })
    revenueByMonth.set(key, 0)
  }
  for (const p of payments || []) {
    if (p.status === 'failed') continue
    const d = new Date(p.created_at)
    const key = d.toLocaleString('en-GB', { month: 'short', year: '2-digit' })
    if (revenueByMonth.has(key)) {
      revenueByMonth.set(key, (revenueByMonth.get(key) || 0) + Number(p.amount))
    }
  }
  // Paid 1-2-1s live in coaching_charges, not payments. Add them in. See src/lib/analytics-revenue.ts.
  const { data: oneToOneCharges } = await supabase
    .from('coaching_charges')
    .select('status, amount_pence, cash_received_at, updated_at, created_at')
    .eq('organisation_id', orgId)
    .in('status', ['paid_online', 'paid_cash'])
    .gte('updated_at', sixMonthsAgo.toISOString())
  const oneToOneMonths = oneToOneByMonth(
    (oneToOneCharges || []) as OneToOneCharge[],
    (d) => d.toLocaleString('en-GB', { month: 'short', year: '2-digit' }),
    Array.from(revenueByMonth.keys()),
  )
  for (const [key, pounds] of oneToOneMonths) revenueByMonth.set(key, (revenueByMonth.get(key) || 0) + pounds)
  const oneToOneRevenue = Math.round([...oneToOneMonths.values()].reduce((a, b) => a + b, 0))
  // The 1-2-1 section below (No.1, 19 Oct 2026: Analytics showed one line about 1-2-1s).
  const oneToOneToday = todayLondon()
  const [oneToOneMoney, oneToOneActivity] = orgId
    ? await Promise.all([loadOneToOneMoney(adminClient(), orgId as string), loadOneToOneActivity(adminClient(), orgId as string, monthStart(oneToOneToday), monthEnd(oneToOneToday), oneToOneToday)])
    : [[], null]
  const oneToOneSum = summarise(oneToOneMoney)
  const oneToOneMonthName = new Date(`${oneToOneToday}T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' })
  const showOneToOne = oneToOneMoney.length > 0 || (oneToOneActivity && (oneToOneActivity.regularsLive + oneToOneActivity.regularsWaiting + oneToOneActivity.sessionsThisMonth) > 0)

  const revenueData = Array.from(revenueByMonth.entries()).map(([label, value]) => ({
    label,
    value: Math.round(value),
  }))
  const totalRevenue = revenueData.reduce((sum, d) => sum + d.value, 0)

  // ── Player growth (cumulative by month) ──
  const { data: allPlayers } = await supabase
    .from('players')
    .select('created_at')
    .eq('organisation_id', orgId)
    .order('created_at')

  const playersByMonth = new Map<string, number>()
  for (let i = 5; i >= 0; i--) {
    const d = new Date()
    d.setMonth(d.getMonth() - i)
    const key = d.toLocaleString('en-GB', { month: 'short', year: '2-digit' })
    playersByMonth.set(key, 0)
  }
  let cumulative = 0
  const sortedPlayers = [...(allPlayers || [])].sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  )
  // Count players before our 6-month window
  for (const p of sortedPlayers) {
    if (new Date(p.created_at) < sixMonthsAgo) {
      cumulative++
    }
  }
  for (const [key] of playersByMonth) {
    const monthPlayers = sortedPlayers.filter((p) => {
      const d = new Date(p.created_at)
      return d.toLocaleString('en-GB', { month: 'short', year: '2-digit' }) === key
    })
    cumulative += monthPlayers.length
    playersByMonth.set(key, cumulative)
  }
  const growthData = Array.from(playersByMonth.entries()).map(([label, value]) => ({
    label,
    value,
  }))
  const totalPlayers = allPlayers?.length || 0

  // ── Attendance heatmap (by day of week) ──
  const { data: attendanceRecords } = await supabase
    .from('attendance')
    .select('session_date, present')
    .eq('organisation_id', orgId)
    .eq('present', true)
    .gte('session_date', sixMonthsAgo.toISOString().split('T')[0])

  const dayCountMap = new Map<number, number>()
  for (const a of attendanceRecords || []) {
    const dayIndex = (new Date(a.session_date).getDay() + 6) % 7 // Convert to Mon=0
    dayCountMap.set(dayIndex, (dayCountMap.get(dayIndex) || 0) + 1)
  }
  const heatmapData = Array.from({ length: 7 }, (_, i) => ({
    day: i,
    hour: 0,
    count: dayCountMap.get(i) || 0,
  }))

  // ── Active subscriptions ──
  const { count: activeSubs } = await supabase
    .from('payments')
    .select('*', { count: 'exact', head: true })
    .eq('organisation_id', orgId)
    .eq('status', 'active')

  // ── MRR forecast — same logic as the home-page widget ──
  const { count: activeSubCount } = await supabase
    .from('subscriptions')
    .select('id', { count: 'exact', head: true })
    .eq('organisation_id', orgId)
    .eq('status', 'active')

  const { data: subForecastRows } = await supabase
    .from('subscriptions')
    .select('status, plan:subscription_plans(amount, interval)')
    .eq('organisation_id', orgId)
    .in('status', ['active', 'past_due', 'trialing'])

  let forecastMrr = 0
  let forecastAtRiskMrr = 0
  let forecastAtRiskCount = 0
  let forecastTrialingMrr = 0
  let forecastTrialingCount = 0
  for (const row of subForecastRows || []) {
    const plan = row.plan as unknown as { amount: number | string; interval?: string } | null
    if (!plan) continue
    const amount = Number(plan.amount) || 0
    const monthly = plan.interval === 'year' ? amount / 12 : amount
    if (row.status === 'active') forecastMrr += monthly
    else if (row.status === 'past_due') {
      forecastAtRiskMrr += monthly
      forecastAtRiskCount += 1
    } else if (row.status === 'trialing') {
      forecastTrialingMrr += monthly
      forecastTrialingCount += 1
    }
  }
  const forecastArr = forecastMrr * 12

  // Fetch org slug for the empty-state CTA
  const { data: orgDataForForecast } = await supabase
    .from('organisations')
    .select('slug')
    .eq('id', orgId)
    .single()
  const forecastBookingSlug = orgDataForForecast?.slug as string | undefined

  // ── Top classes by fill rate ──
  const { data: groups } = await supabase
    .from('training_groups')
    .select('id, name, max_capacity, coach_id, day_of_week, time_slot')
    .eq('organisation_id', orgId)

  const { data: enrolments } = await supabase
    .from('enrolments')
    .select('training_group_id, player_id')
    .eq('organisation_id', orgId)
    .eq('status', 'active')

  const enrolCountMap = new Map<string, number>()
  for (const e of enrolments || []) {
    const gid = (e as Record<string, string>).training_group_id || (e as Record<string, string>).group_id
    if (gid) enrolCountMap.set(gid, (enrolCountMap.get(gid) || 0) + 1)
  }

  const classStats = (groups || [])
    .map((g) => {
      const enrolled = enrolCountMap.get(g.id) || 0
      const capacity = g.max_capacity ?? 20
      return {
        name: g.name,
        enrolled,
        capacity,
        fillRate: Math.round((enrolled / capacity) * 100),
      }
    })
    .sort((a, b) => b.fillRate - a.fillRate)

  // ── Player retention rate ──
  // Players created 3+ months ago who still have an active enrolment
  const threeMonthsAgo = new Date()
  threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3)

  const { data: oldPlayers } = await supabase
    .from('players')
    .select('id')
    .eq('organisation_id', orgId)
    .lte('created_at', threeMonthsAgo.toISOString())

  const oldPlayerIds = (oldPlayers || []).map((p) => p.id)
  let retainedCount = 0
  if (oldPlayerIds.length > 0) {
    const { data: retainedEnrolments } = await supabase
      .from('enrolments')
      .select('player_id')
      .eq('organisation_id', orgId)
      .eq('status', 'active')
      .in('player_id', oldPlayerIds)

    const uniqueRetained = new Set((retainedEnrolments || []).map((e) => e.player_id))
    retainedCount = uniqueRetained.size
  }
  const retentionRate = oldPlayerIds.length > 0
    ? Math.round((retainedCount / oldPlayerIds.length) * 100)
    : 100
  const retentionColor = retentionRate >= 80 ? '#4ecde6' : retentionRate >= 50 ? '#d8a95a' : '#ef8a84'

  // ── Churn tracking (cancelled enrolments in last 30 days) ──
  const thirtyDaysAgo = new Date()
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30)

  const { data: allEnrolments } = await supabase
    .from('enrolments')
    .select('status, enrolled_at')
    .eq('organisation_id', orgId)

  const totalEnrolmentCount = (allEnrolments || []).length
  const cancelledRecent = (allEnrolments || []).filter(
    (e) => e.status === 'cancelled' && e.enrolled_at && new Date(e.enrolled_at) >= thirtyDaysAgo
  )
  // Cancelled enrolments whose enrolled_at falls within the last 30 days
  const churnCount = cancelledRecent.length
  const churnRate = totalEnrolmentCount > 0
    ? Math.round((churnCount / totalEnrolmentCount) * 100)
    : 0

  // ── Top classes by attendance rate ──
  const { data: attendanceByGroup } = await supabase
    .from('attendance')
    .select('group_id, present')
    .eq('organisation_id', orgId)
    .gte('session_date', sixMonthsAgo.toISOString().split('T')[0])

  // Build BOTH present and total maps so the rate is mathematically clean.
  // The previous code only fetched present=true rows then divided by an
  // arbitrary "~6 months" constant — which mangled the percentage so a
  // class with 100% attendance showed 16% on the admin dashboard.
  const attendanceCountMap = new Map<string, number>()
  const totalMarksMap = new Map<string, number>()
  for (const a of attendanceByGroup || []) {
    const gid = a.group_id
    if (!gid) continue
    totalMarksMap.set(gid, (totalMarksMap.get(gid) || 0) + 1)
    if (a.present) {
      attendanceCountMap.set(gid, (attendanceCountMap.get(gid) || 0) + 1)
    }
  }

  const classAttendanceStats = (groups || [])
    .map((g) => {
      const enrolled = enrolCountMap.get(g.id) || 0
      const attended = attendanceCountMap.get(g.id) || 0
      const totalMarks = totalMarksMap.get(g.id) || 0
      // Attendance rate = present marks / total marks recorded.
      const attendanceRate = totalMarks > 0 ? Math.round((attended / totalMarks) * 100) : 0
      return {
        name: g.name,
        enrolled,
        attended,
        attendanceRate,
      }
    })
    .sort((a, b) => b.attendanceRate - a.attendanceRate)
    .slice(0, 5)

  // ── Revenue per player ──
  const activePlayerCount = enrolments?.length
    ? new Set(enrolments.map((e) => (e as Record<string, string>).player_id)).size
    : 0
  const revenuePerPlayer = activePlayerCount > 0
    ? Math.round(totalRevenue / activePlayerCount)
    : 0

  // ── Recent signups ──
  const { data: recentPlayers } = await supabase
    .from('players')
    .select('id, full_name, created_at, enrolments(group:training_groups(name))')
    .eq('organisation_id', orgId)
    .order('created_at', { ascending: false })
    .limit(10)

  // Monthly growth %
  const lastMonth = growthData.length >= 2 ? growthData[growthData.length - 2].value : 0
  const thisMonth = growthData.length >= 1 ? growthData[growthData.length - 1].value : 0
  const monthlyGrowth = lastMonth > 0 ? Math.round(((thisMonth - lastMonth) / lastMonth) * 100) : 0

  // ════════════════════════════════════════════════════════════════════
  // TIER 7 ANALYTICS — added 2026-05-26
  // ════════════════════════════════════════════════════════════════════

  // ── T7.1 Coach activity dashboard ──
  // For each coach: reviews completed (90d), unique players scored, attendance rate of their groups (180d)
  const ninetyDaysAgo = new Date()
  ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 90)
  const oneEightyDaysAgo = new Date()
  oneEightyDaysAgo.setDate(oneEightyDaysAgo.getDate() - 180)

  const { data: coaches } = await supabase
    .from('profiles')
    .select('id, full_name, role')
    .eq('organisation_id', orgId)
    .in('role', ['coach', 'admin'])

  const { data: coachReviews } = await supabase
    .from('progress_reviews')
    .select('coach_id, player_id, review_date')
    .eq('organisation_id', orgId)
    .gte('review_date', ninetyDaysAgo.toISOString().split('T')[0])

  // Map of group_id → coach_id (groups owned by a coach)
  const groupCoachMap = new Map<string, string>()
  for (const g of (groups || []) as Array<{ id: string; coach_id?: string }>) {
    if (g.coach_id) groupCoachMap.set(g.id, g.coach_id)
  }

  const { data: coachAttendance } = await supabase
    .from('attendance')
    .select('group_id, present')
    .eq('organisation_id', orgId)
    .gte('session_date', oneEightyDaysAgo.toISOString().split('T')[0])

  const coachReviewCount = new Map<string, number>()
  const coachPlayersScored = new Map<string, Set<string>>()
  for (const r of coachReviews || []) {
    coachReviewCount.set(r.coach_id, (coachReviewCount.get(r.coach_id) || 0) + 1)
    if (!coachPlayersScored.has(r.coach_id)) coachPlayersScored.set(r.coach_id, new Set())
    coachPlayersScored.get(r.coach_id)!.add(r.player_id)
  }

  const coachAttendTotal = new Map<string, number>()
  const coachAttendPresent = new Map<string, number>()
  for (const a of coachAttendance || []) {
    const cid = groupCoachMap.get(a.group_id)
    if (!cid) continue
    coachAttendTotal.set(cid, (coachAttendTotal.get(cid) || 0) + 1)
    if (a.present) coachAttendPresent.set(cid, (coachAttendPresent.get(cid) || 0) + 1)
  }

  const coachStats = (coaches || [])
    .map((c) => {
      const reviews = coachReviewCount.get(c.id) || 0
      const playersScored = coachPlayersScored.get(c.id)?.size || 0
      const total = coachAttendTotal.get(c.id) || 0
      const present = coachAttendPresent.get(c.id) || 0
      const rate = total > 0 ? Math.round((present / total) * 100) : null
      return {
        id: c.id,
        name: c.full_name,
        role: c.role,
        reviews,
        playersScored,
        attendanceRate: rate,
        attendanceSampleSize: total,
      }
    })
    .sort((a, b) => b.reviews - a.reviews)

  // ── T7.2 Class fill rate heatmap ──
  // 7×4 grid of (day_of_week × time-of-day bucket) showing average fill % across classes that occupy that cell
  const TIME_BUCKETS = [
    { key: 'morning', label: 'AM', range: [6, 12] as [number, number] },
    { key: 'lunch', label: 'Lunch', range: [12, 15] as [number, number] },
    { key: 'afternoon', label: 'Afternoon', range: [15, 18] as [number, number] },
    { key: 'evening', label: 'Evening', range: [18, 22] as [number, number] },
  ]
  const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
  const DAY_KEYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']

  function parseHourFromTimeSlot(slot: string | null | undefined): number | null {
    if (!slot) return null
    const m = slot.match(/(\d{1,2})(?::(\d{2}))?/)
    if (!m) return null
    const h = parseInt(m[1], 10)
    return Number.isFinite(h) ? h : null
  }
  function bucketForHour(h: number): number {
    for (let i = 0; i < TIME_BUCKETS.length; i++) {
      const [lo, hi] = TIME_BUCKETS[i].range
      if (h >= lo && h < hi) return i
    }
    return -1
  }

  type HeatCell = { fillSum: number; count: number; classes: Array<{ name: string; fill: number }> }
  const heatGrid: HeatCell[][] = Array.from({ length: 7 }, () =>
    Array.from({ length: TIME_BUCKETS.length }, () => ({ fillSum: 0, count: 0, classes: [] }))
  )

  for (const g of (groups || []) as Array<{ id: string; name: string; max_capacity?: number; day_of_week?: string; time_slot?: string }>) {
    const dayKey = (g.day_of_week || '').toLowerCase()
    const dayIdx = DAY_KEYS.indexOf(dayKey)
    if (dayIdx < 0) continue
    const hour = parseHourFromTimeSlot(g.time_slot)
    if (hour == null) continue
    const bucketIdx = bucketForHour(hour)
    if (bucketIdx < 0) continue
    const enrolled = enrolCountMap.get(g.id) || 0
    const capacity = g.max_capacity ?? 20
    const fill = Math.round((enrolled / capacity) * 100)
    const cell = heatGrid[dayIdx][bucketIdx]
    cell.fillSum += fill
    cell.count += 1
    cell.classes.push({ name: g.name, fill })
  }

  // ── T7.3 Parent engagement scoring ──
  // Heuristic score 0–100 based on signals we already have. Real login tracking would require
  // querying auth.users.last_sign_in_at via a service-role function — left for later.
  const { data: parentRows } = await supabase
    .from('profiles')
    .select('id, full_name, email, created_at')
    .eq('organisation_id', orgId)
    .eq('role', 'parent')

  const parentIds = (parentRows || []).map((p) => p.id)

  const { data: parentChildren } = parentIds.length > 0
    ? await supabase
        .from('players')
        .select('id, parent_id')
        .in('parent_id', parentIds)
    : { data: [] }

  const childrenByParent = new Map<string, string[]>()
  for (const c of parentChildren || []) {
    if (!childrenByParent.has(c.parent_id)) childrenByParent.set(c.parent_id, [])
    childrenByParent.get(c.parent_id)!.push(c.id)
  }

  // Recent attendance for these children
  const allChildIds = (parentChildren || []).map((c) => c.id)
  const thirtyDaysAgoIso = new Date()
  thirtyDaysAgoIso.setDate(thirtyDaysAgoIso.getDate() - 30)
  const { data: recentAttendance } = allChildIds.length > 0
    ? await supabase
        .from('attendance')
        .select('player_id, present, session_date')
        .in('player_id', allChildIds)
        .gte('session_date', thirtyDaysAgoIso.toISOString().split('T')[0])
    : { data: [] }

  const attendByChild = new Map<string, { total: number; present: number }>()
  for (const a of recentAttendance || []) {
    if (!attendByChild.has(a.player_id)) attendByChild.set(a.player_id, { total: 0, present: 0 })
    const rec = attendByChild.get(a.player_id)!
    rec.total += 1
    if (a.present) rec.present += 1
  }

  // Active enrolments per parent's child
  const enrolmentByChild = new Map<string, string[]>()
  for (const e of enrolments || []) {
    const pid = (e as Record<string, string>).player_id
    if (!pid) continue
    if (!enrolmentByChild.has(pid)) enrolmentByChild.set(pid, [])
    enrolmentByChild.get(pid)!.push(((e as Record<string, string>).training_group_id || (e as Record<string, string>).group_id) || '')
  }

  // Subscriptions by parent
  const { data: parentSubsRows } = parentIds.length > 0
    ? await supabase
        .from('subscriptions')
        .select('parent_id, status')
        .eq('organisation_id', orgId)
        .in('parent_id', parentIds)
    : { data: [] }

  const subsByParent = new Map<string, string[]>()
  for (const s of parentSubsRows || []) {
    const pid = (s as Record<string, string>).parent_id
    if (!pid) continue
    if (!subsByParent.has(pid)) subsByParent.set(pid, [])
    subsByParent.get(pid)!.push(s.status)
  }

  const parentEngagement = (parentRows || []).map((p) => {
    const children = childrenByParent.get(p.id) || []
    const childCount = children.length
    let score = 30 // baseline for existing on the platform
    const reasons: string[] = []

    // Subscription health
    const subs = subsByParent.get(p.id) || []
    const hasActive = subs.includes('active') || subs.includes('trialing')
    const hasPastDue = subs.includes('past_due')
    if (hasActive) { score += 30; reasons.push('Active sub') }
    if (hasPastDue) { score -= 25; reasons.push('Payment issue') }
    if (!hasActive && !hasPastDue && subs.length === 0 && childCount > 0) {
      score -= 15
      reasons.push('No subscription')
    }

    // Recent attendance — most reliable engagement signal
    let attendTotal = 0
    let attendPresent = 0
    for (const cid of children) {
      const a = attendByChild.get(cid)
      if (!a) continue
      attendTotal += a.total
      attendPresent += a.present
    }
    if (attendTotal > 0) {
      const rate = attendPresent / attendTotal
      if (rate >= 0.85) { score += 25; reasons.push(`${Math.round(rate*100)}% attendance`) }
      else if (rate >= 0.5) { score += 10; reasons.push(`${Math.round(rate*100)}% attendance`) }
      else { score -= 20; reasons.push(`Only ${Math.round(rate*100)}% attendance`) }
    } else if (childCount > 0 && hasActive) {
      score -= 10
      reasons.push('No recent attendance')
    }

    // Multiple children = stickier
    if (childCount >= 2) { score += 10; reasons.push(`${childCount} children`) }

    score = Math.max(0, Math.min(100, score))
    let band: 'champion' | 'engaged' | 'at_risk' | 'churning'
    if (score >= 75) band = 'champion'
    else if (score >= 50) band = 'engaged'
    else if (score >= 25) band = 'at_risk'
    else band = 'churning'

    return { id: p.id, name: p.full_name, email: p.email, score, band, reasons, childCount }
  })

  const engagementCounts = {
    champion: parentEngagement.filter((p) => p.band === 'champion').length,
    engaged: parentEngagement.filter((p) => p.band === 'engaged').length,
    at_risk: parentEngagement.filter((p) => p.band === 'at_risk').length,
    churning: parentEngagement.filter((p) => p.band === 'churning').length,
  }
  // Surface the at-risk parents prominently — these are the churn candidates
  const atRiskParents = parentEngagement
    .filter((p) => p.band === 'at_risk' || p.band === 'churning')
    .sort((a, b) => a.score - b.score)
    .slice(0, 8)

  // ── T7.4 Funnel analytics ──
  // Real page-view tracking would need an events table. For now, we approximate from existing data:
  //   Step 1: Parent signed up (profiles.role='parent')
  //   Step 2: Added at least one child (players exists with parent_id)
  //   Step 3: At least one enrolment for any of their children
  //   Step 4: Active or trialing subscription
  // Window: last 60 days.
  const sixtyDaysAgo = new Date()
  sixtyDaysAgo.setDate(sixtyDaysAgo.getDate() - 60)
  const recentParents = (parentRows || []).filter(
    (p) => new Date(p.created_at) >= sixtyDaysAgo
  )

  let funnel_signups = recentParents.length
  let funnel_added_child = 0
  let funnel_enrolled = 0
  let funnel_subscribed = 0

  for (const p of recentParents) {
    const childIds = childrenByParent.get(p.id) || []
    if (childIds.length > 0) {
      funnel_added_child++
      const hasEnrolment = childIds.some((cid) => (enrolmentByChild.get(cid)?.length || 0) > 0)
      if (hasEnrolment) {
        funnel_enrolled++
        const subs = subsByParent.get(p.id) || []
        if (subs.includes('active') || subs.includes('trialing')) {
          funnel_subscribed++
        }
      }
    }
  }
  const funnelSteps = [
    { label: 'Signed up', count: funnel_signups, color: '#4ecde6' },
    { label: 'Added a child', count: funnel_added_child, color: '#4ecde6' },
    { label: 'Booked a class', count: funnel_enrolled, color: '#4ecde6' },
    { label: 'Subscribed', count: funnel_subscribed, color: '#4ecde6' },
  ]

  // ── T7.5 Cohort retention ──
  // Group parents by signup month for the last 6 months. For each cohort, calculate retention
  // at month-0, month-1, ... month-5 where "retained" = has at least one active enrolment
  // OR an active/trialing subscription in that month.
  function monthKey(d: Date): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
  }
  function monthLabel(d: Date): string {
    return d.toLocaleString('en-GB', { month: 'short', year: '2-digit' })
  }

  const cohortMonths: { key: string; label: string; date: Date }[] = []
  for (let i = 5; i >= 0; i--) {
    const d = new Date()
    d.setDate(1)
    d.setMonth(d.getMonth() - i)
    cohortMonths.push({ key: monthKey(d), label: monthLabel(d), date: new Date(d) })
  }

  // Build parents-by-cohort-month
  const parentsByCohort = new Map<string, string[]>()
  for (const p of parentRows || []) {
    const k = monthKey(new Date(p.created_at))
    if (!parentsByCohort.has(k)) parentsByCohort.set(k, [])
    parentsByCohort.get(k)!.push(p.id)
  }

  // Pull all enrolments with created_at for retention computation
  const { data: cohortEnrolments } = await supabase
    .from('enrolments')
    .select('player_id, status, enrolled_at')
    .eq('organisation_id', orgId)

  // Map child → parent
  const parentOfChild = new Map<string, string>()
  for (const c of parentChildren || []) {
    parentOfChild.set(c.id, c.parent_id)
  }

  // For each cohort × each subsequent month, count parents who were "active" that month.
  // Active = had at least one enrolment created on or before that month's end and not cancelled before its start.
  // (Heuristic; without a proper monthly snapshot table this is the best signal we have.)
  type CohortRow = { cohortKey: string; label: string; size: number; retention: (number | null)[] }
  const cohortRows: CohortRow[] = cohortMonths.map((cohort) => {
    const cohortParentIds = parentsByCohort.get(cohort.key) || []
    const size = cohortParentIds.length
    const retention: (number | null)[] = []

    for (let monthOffset = 0; monthOffset < cohortMonths.length; monthOffset++) {
      const targetIdx = cohortMonths.findIndex((c) => c.key === cohort.key) + monthOffset
      if (targetIdx >= cohortMonths.length || size === 0) {
        retention.push(null)
        continue
      }
      const targetMonth = cohortMonths[targetIdx].date
      const monthEnd = new Date(targetMonth.getFullYear(), targetMonth.getMonth() + 1, 0)

      let activeThisMonth = 0
      for (const pid of cohortParentIds) {
        const childIds = childrenByParent.get(pid) || []
        // Check if any child had an enrolment that was active during target month
        const wasActive = childIds.some((cid) => {
          const enrols = (cohortEnrolments || []).filter((e) => e.player_id === cid)
          return enrols.some((e) => {
            if (!e.enrolled_at) return false
            const enrolDate = new Date(e.enrolled_at)
            if (enrolDate > monthEnd) return false
            // If cancelled, we don't know when so we assume cancellation already happened
            // for any enrolment whose status is cancelled and target month is the most recent
            // Simpler: count if status is active OR if status=cancelled but only at the cohort month and the month right after
            if (e.status === 'cancelled') {
              return monthOffset === 0
            }
            return true
          })
        })
        if (wasActive) activeThisMonth++
      }
      retention.push(size > 0 ? Math.round((activeThisMonth / size) * 100) : 0)
    }
    return { cohortKey: cohort.key, label: cohort.label, size, retention }
  })

  // Dec 2026 premium look — presentation only. Every number below is the one computed above.
  const statCard = 'flex min-w-0 flex-col gap-2.5 rounded-[18px] border border-white/[0.06] bg-[#0f1a2b] px-5 py-[18px] shadow-[0_18px_40px_rgba(0,0,0,0.32)]'
  const panel = 'min-w-0 rounded-[18px] border border-white/[0.06] bg-[#0f1a2b] p-5 shadow-[0_18px_40px_rgba(0,0,0,0.32)] sm:p-6'
  const panelTitle = 'font-display text-[17px] font-bold text-white'
  const panelSub = 'mt-0.5 text-[12.5px] text-[#8c9ab0]'
  const periodChip = 'shrink-0 rounded-full border border-white/[0.08] px-2.5 py-0.5 text-[11px] font-medium text-[#a9b6ca]'
  const th = 'py-2.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8c9ab0]'
  const dayData = heatmapData.map((d) => ({ label: DAYS[d.day], value: d.count }))
  const busiestDay = dayData.reduce((best, d) => (d.value > best.value ? d : best), dayData[0])
  const fillTone = (pct: number): 'red' | 'gold' | 'cyan' => (pct >= 90 ? 'red' : pct >= 70 ? 'gold' : 'cyan')
  const attendTone = (pct: number): 'green' | 'gold' | 'red' => (pct >= 80 ? 'green' : pct >= 50 ? 'gold' : 'red')
  const toneText = { green: 'text-[#7fd4ab]', gold: 'text-[#e2bc7a]', red: 'text-[#f3a29d]', cyan: 'text-white' } as const

  return (
    <div className="bg-[#080e18] -m-6 lg:-m-8 p-4 sm:p-6 lg:p-8 min-h-screen text-white space-y-[22px]">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[28px] font-extrabold tracking-[-0.02em] text-white sm:text-[32px]">Analytics</h1>
          <p className="mt-1 text-sm text-[#a9b6ca]">Track your academy&apos;s performance</p>
        </div>
      </div>

      {/* Key metrics — the summary strip */}
      <section aria-label="Your academy at a glance" className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4" data-testid="analytics-summary">
        <MetricCard label="Total Revenue" value={`£${totalRevenue.toLocaleString()}`} sub={oneToOneRevenue > 0 ? `Last 6 months · £${oneToOneRevenue.toLocaleString()} from 1-2-1s` : 'Last 6 months'} tone="cyan" />
        <MetricCard label="Total Players" value={totalPlayers.toString()} sub="All time" />
        <MetricCard label="Active Subscriptions" value={(activeSubs || 0).toString()} sub="Current" />
        <MetricCard
          label="Monthly Growth"
          value={`${monthlyGrowth > 0 ? '+' : ''}${monthlyGrowth}%`}
          sub="Players"
          tone={monthlyGrowth > 0 ? 'green' : monthlyGrowth < 0 ? 'red' : undefined}
        />
      </section>

      {/* Recurring revenue forecast — true MRR (not what landed in the bank). */}
      <RecurringRevenueCard
        mrr={forecastMrr}
        arr={forecastArr}
        activeSubs={activeSubCount || 0}
        atRiskMrr={forecastAtRiskMrr}
        atRiskCount={forecastAtRiskCount}
        trialingCount={forecastTrialingCount}
        trialingMrr={forecastTrialingMrr}
        bookingSlug={forecastBookingSlug}
      />

      {/* 1-2-1s: money and sessions (src/lib/one-to-one/money-report.ts) */}
      {showOneToOne && oneToOneActivity && (
        <section className={`${panel} space-y-4`} data-testid="analytics-one-to-ones">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className={panelTitle}>1-2-1s</h2>
            <Link href="/dashboard/payments" className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#4ecde6] hover:underline">Every 1-2-1 payment is on Payments <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden><path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" /></svg></Link>
          </div>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <MetricCard inset label="Paid for 1-2-1s" value={`£${(oneToOneSum.paidPence / 100).toLocaleString('en-GB', { maximumFractionDigits: 2 })}`} sub="All time, card and cash" tone="cyan" />
            <MetricCard inset label="Waiting to be paid" value={`£${((oneToOneSum.waitingPence + oneToOneSum.failedPence) / 100).toLocaleString('en-GB', { maximumFractionDigits: 2 })}`} sub={`${oneToOneSum.waitingCount + oneToOneSum.failedCount} family months${oneToOneSum.failedCount ? ` · ${oneToOneSum.failedCount} card failed` : ''}`} tone={oneToOneSum.waitingPence + oneToOneSum.failedPence > 0 ? 'red' : undefined} />
            <MetricCard inset label="Regulars" value={`${oneToOneActivity.regularsLive} live`} sub={`${oneToOneActivity.regularsWaiting} waiting on their set-up link`} />
            <MetricCard inset label="Sessions not marked" value={oneToOneActivity.notMarked.toString()} sub="Past sessions with no Coached or No show" tone={oneToOneActivity.notMarked > 0 ? 'gold' : undefined} />
          </div>
          {oneToOneActivity.perCoach.length > 0 && (
            <div>
              <p className="mb-3 text-[12.5px] font-medium text-[#a9b6ca]">Sessions in {oneToOneMonthName} by coach · {oneToOneActivity.sessionsThisMonth} in all</p>
              <div className="space-y-3">
                {oneToOneActivity.perCoach.map(([coach, n]) => (
                  <MeterRow key={coach} label={coach} value={String(n)} pct={Math.round((n / oneToOneActivity.perCoach[0][1]) * 100)} />
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Retention, Churn & Revenue per player */}
      <section aria-label="Keeping players" className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
        <div className={statCard}>
          <div className="flex items-center justify-between gap-2">
            <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8c9ab0]">Player Retention</p>
            <span className="rounded-full border px-2 py-0.5 text-[10.5px] font-semibold" style={{ borderColor: retentionColor + '55', color: retentionColor }}>
              {retentionRate >= 80 ? 'Healthy' : retentionRate >= 50 ? 'At Risk' : 'Critical'}
            </span>
          </div>
          <p className="font-display text-[30px] font-extrabold leading-none tracking-[-0.02em] tabular-nums text-white">{retentionRate}%</p>
          <div className="h-1.5 rounded-full bg-[#1b2b44]"><div className="h-1.5 rounded-full" style={{ width: `${Math.min(100, retentionRate)}%`, backgroundColor: retentionColor }} /></div>
          <p className="text-[12.5px] text-[#8c9ab0]">
            {retainedCount} of {oldPlayerIds.length} players from 3+ months ago still active
          </p>
        </div>

        <div className={statCard}>
          <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8c9ab0]">Churn</p>
          <p className={`font-display text-[30px] font-extrabold leading-none tracking-[-0.02em] tabular-nums ${churnRate > 10 ? 'text-[#f3a29d]' : churnRate > 5 ? 'text-[#e2bc7a]' : 'text-white'}`}>
            {churnCount} <span className="font-sans text-sm font-medium text-[#8c9ab0]">cancelled</span>
          </p>
          <p className="text-[12.5px] text-[#8c9ab0]">
            {churnRate}% of {totalEnrolmentCount} total enrolments
          </p>
        </div>

        <div className={statCard}>
          <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8c9ab0]">Revenue per Player</p>
          <p className="font-display text-[30px] font-extrabold leading-none tracking-[-0.02em] tabular-nums text-white">
            &pound;{revenuePerPlayer.toLocaleString()}
          </p>
          <p className="text-[12.5px] text-[#8c9ab0]">
            &pound;{totalRevenue.toLocaleString()} across {activePlayerCount} active players (6 mo)
          </p>
        </div>
      </section>

      {/* Charts row */}
      <div className="grid grid-cols-1 gap-[22px] lg:grid-cols-2">
        <section className={panel}>
          <div className="mb-5 flex items-start justify-between gap-3">
            <div>
              <h3 className={panelTitle}>Revenue</h3>
              <p className={panelSub}>Monthly revenue over the last 6 months</p>
            </div>
            <span className="shrink-0 font-display text-lg font-bold tabular-nums text-white">£{totalRevenue.toLocaleString()}</span>
          </div>
          <ColumnChart data={revenueData} prefix="£" emptyText="No data available." />
        </section>
        <section className={panel}>
          <div className="mb-5 flex items-start justify-between gap-3">
            <div>
              <h3 className={panelTitle}>Player Growth</h3>
              <p className={panelSub}>Cumulative player count over time</p>
            </div>
            <span className="shrink-0 font-display text-lg font-bold tabular-nums text-white">{totalPlayers}</span>
          </div>
          <TrendChart data={growthData} />
        </section>
      </div>

      {/* Attendance by day + Top Classes */}
      <div className="grid grid-cols-1 gap-[22px] lg:grid-cols-2">
        <section className={panel}>
          <div className="mb-5 flex items-start justify-between gap-3">
            <div>
              <h3 className={panelTitle}>Attendance by Day</h3>
              <p className={panelSub}>Which days are busiest</p>
            </div>
            <span className={periodChip}>{busiestDay && busiestDay.value > 0 ? `Busiest: ${busiestDay.label}` : 'Last 6 months'}</span>
          </div>
          <ColumnChart data={dayData} />
        </section>

        <section className={panel}>
          <div className="mb-5">
            <h3 className={panelTitle}>Top Classes</h3>
            <p className={panelSub}>Sorted by fill rate</p>
          </div>
          <div className="space-y-4">
            {classStats.slice(0, 6).map((c) => (
              <MeterRow key={c.name} label={c.name} note={`${c.enrolled}/${c.capacity}`} value={`${c.fillRate}%`} pct={c.fillRate} tone={fillTone(c.fillRate)} />
            ))}
            {classStats.length === 0 && (
              <p className="text-sm text-[#8c9ab0]">No classes yet</p>
            )}
          </div>
        </section>
      </div>

      {/* Top Classes by Attendance Rate */}
      <section className={panel}>
        <div className="mb-5">
          <h3 className={panelTitle}>Top Classes by Attendance</h3>
          <p className={panelSub}>Ranked by attendance rate over the last 6 months</p>
        </div>
        <div className="space-y-4">
          {classAttendanceStats.map((c, i) => (
            <div key={c.name} className="flex items-center gap-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#1b2b44] font-display text-[12px] font-bold tabular-nums text-[#c4cfdf]">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <MeterRow label={c.name} note={`${c.attended} sessions attended`} value={`${c.attendanceRate}%`} pct={c.attendanceRate} tone={attendTone(c.attendanceRate) === 'green' ? 'cyan' : attendTone(c.attendanceRate)} />
              </div>
            </div>
          ))}
          {classAttendanceStats.length === 0 && (
            <p className="text-sm text-[#8c9ab0]">No attendance data yet</p>
          )}
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════════ */}
      {/* TIER 7 ANALYTICS — Coach activity, fill-rate heatmap,        */}
      {/* engagement scoring, funnel, cohort retention                  */}
      {/* ═══════════════════════════════════════════════════════════ */}

      <div className="border-t border-white/[0.06] pt-5">
        <h2 className="font-display text-[22px] font-extrabold tracking-[-0.01em] text-white">Deep Insights</h2>
        <p className="mt-1 text-sm text-[#a9b6ca]">
          The signals you need to spot rockstars, plug leaks, and predict churn before it happens
        </p>
      </div>

      {/* T7.1 — Coach activity dashboard */}
      <section className={panel}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className={panelTitle}>Coach Activity</h3>
            <p className={panelSub}>Reviews completed, unique players scored, and attendance rate of their groups</p>
          </div>
          <span className={periodChip}>Last 90 days</span>
        </div>
        {coachStats.length === 0 ? (
          <p className="mt-4 text-sm text-[#8c9ab0]">No coaches yet</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-white/[0.06]">
                  <th className={`${th} text-left`}>Coach</th>
                  <th className={`${th} hidden text-left sm:table-cell`}>Role</th>
                  <th className={`${th} text-right`}>Reviews</th>
                  <th className={`${th} text-right`}>Players</th>
                  <th className={`${th} text-right`}>Attendance</th>
                </tr>
              </thead>
              <tbody>
                {coachStats.map((c) => {
                  const isRockstar = c.reviews >= 10
                  const rateTone = c.attendanceRate == null
                    ? 'text-[#8c9ab0]'
                    : toneText[attendTone(c.attendanceRate) === 'green' ? 'cyan' : attendTone(c.attendanceRate)]
                  return (
                    <tr key={c.id} className="border-b border-white/[0.04] last:border-b-0 hover:bg-white/[0.02]">
                      <td className="py-3 pr-3 font-medium text-white">
                        <span className="flex items-center gap-1.5">
                          {isRockstar && (
                            <svg className="h-3.5 w-3.5 shrink-0 text-[#4ecde6]" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-label="10 or more reviews"><path strokeLinecap="round" strokeLinejoin="round" d="M12 3l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.4 6.8 19.1l1-5.8L3.5 9.2l5.9-.9z" /></svg>
                          )}
                          {c.name}
                        </span>
                      </td>
                      <td className="hidden py-3 capitalize text-[#a9b6ca] sm:table-cell">{c.role}</td>
                      <td className="py-3 text-right font-display font-bold tabular-nums text-white">{c.reviews}</td>
                      <td className="py-3 text-right tabular-nums text-[#c4cfdf]">{c.playersScored}</td>
                      <td className={`py-3 text-right font-display font-bold tabular-nums ${rateTone}`}>
                        {c.attendanceRate == null ? '—' : `${c.attendanceRate}%`}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* T7.2 — Class fill rate heatmap */}
      <section className={panel}>
        <h3 className={panelTitle}>Class Fill Rate Heatmap</h3>
        <p className={panelSub}>Average fill % across all classes that run in each slot — empty cells = no class scheduled</p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[300px] text-xs">
            <thead>
              <tr>
                <th className="py-2 pr-2 text-left"></th>
                {TIME_BUCKETS.map((b) => (
                  <th key={b.key} className="px-1 py-2 text-center text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8c9ab0]">
                    {b.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {DAYS.map((dayLabel, dayIdx) => (
                <tr key={dayLabel}>
                  <td className="py-1 pr-2 text-right text-[12px] font-semibold text-[#a9b6ca]">{dayLabel}</td>
                  {TIME_BUCKETS.map((b, bIdx) => {
                    const cell = heatGrid[dayIdx][bIdx]
                    if (cell.count === 0) {
                      return (
                        <td key={b.key} className="p-1">
                          <div className="h-10 rounded-[9px] border border-dashed border-white/[0.06] bg-white/[0.015]" />
                        </td>
                      )
                    }
                    const avg = Math.round(cell.fillSum / cell.count)
                    return (
                      <td key={b.key} className="p-1">
                        <div
                          className="flex h-10 items-center justify-center rounded-[9px] font-display text-[13px] font-bold tabular-nums"
                          style={{ background: heatCyan(avg), color: heatText(avg) }}
                          title={cell.classes.map((c) => `${c.name}: ${c.fill}%`).join('\n')}
                        >
                          {avg}%
                        </div>
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-[11.5px] text-[#a9b6ca]">
          <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded" style={{ background: heatCyan(20) }} />Underfilled (&lt;40%)</span>
          <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded" style={{ background: heatCyan(55) }} />Healthy (40-70%)</span>
          <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded" style={{ background: heatCyan(80) }} />Filling up (70-90%)</span>
          <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded" style={{ background: heatCyan(100) }} />Nearly full (90%+)</span>
        </div>
      </section>

      {/* T7.3 — Parent engagement scoring + at-risk list */}
      <section className={panel}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className={panelTitle}>Parent Engagement</h3>
            <p className={panelSub}>Based on sub status, recent attendance, and child count — at-risk parents are your churn candidates</p>
          </div>
          <span className={periodChip}>Heuristic 0–100</span>
        </div>
        <div className="mt-4 mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {([
            ['Champions', engagementCounts.champion, 'bg-[#7fd4ab]', 'text-white'],
            ['Engaged', engagementCounts.engaged, 'bg-[#4ecde6]', 'text-white'],
            ['At Risk', engagementCounts.at_risk, 'bg-[#d8a95a]', engagementCounts.at_risk > 0 ? 'text-[#e2bc7a]' : 'text-white'],
            ['Churning', engagementCounts.churning, 'bg-[#ef8a84]', engagementCounts.churning > 0 ? 'text-[#f3a29d]' : 'text-white'],
          ] as const).map(([label, count, dot, text]) => (
            <div key={label} className="rounded-2xl border border-white/[0.06] bg-[#0b1524] px-4 py-3">
              <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8c9ab0]"><span className={`h-1.5 w-1.5 rounded-full ${dot}`} />{label}</p>
              <p className={`mt-1.5 font-display text-2xl font-extrabold tabular-nums ${text}`}>{count}</p>
            </div>
          ))}
        </div>

        {atRiskParents.length > 0 && (
          <div>
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8c9ab0]">Reach Out — Lowest Scores First</p>
            <div className="overflow-hidden rounded-2xl border border-white/[0.06]">
              {atRiskParents.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center gap-3 border-t border-white/[0.05] bg-[#0b1524]/60 px-4 py-3 first:border-t-0"
                >
                  <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border font-display text-sm font-bold tabular-nums ${p.band === 'churning' ? 'border-[#ef8a84]/30 bg-[#ef8a84]/10 text-[#f3a29d]' : 'border-[#d8a95a]/30 bg-[#d8a95a]/10 text-[#e2bc7a]'}`}>
                    {p.score}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-white">{p.name}</p>
                    <p className="truncate text-[12.5px] text-[#8c9ab0]">{p.email}</p>
                    <div className="mt-1 flex flex-wrap gap-1 sm:hidden">
                      {p.reasons.slice(0, 3).map((r, i) => (
                        <span key={i} className="rounded-md bg-[#1b2b44] px-1.5 py-0.5 text-[10.5px] font-medium text-[#c4cfdf]">{r}</span>
                      ))}
                    </div>
                  </div>
                  <div className="hidden max-w-[50%] flex-wrap justify-end gap-1 sm:flex">
                    {p.reasons.slice(0, 3).map((r, i) => (
                      <span
                        key={i}
                        className="whitespace-nowrap rounded-md bg-[#1b2b44] px-1.5 py-0.5 text-[11px] font-medium text-[#c4cfdf]"
                      >
                        {r}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* T7.4 — Funnel analytics */}
      <section className={panel}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className={panelTitle}>Signup Funnel</h3>
            <p className={panelSub}>Drop-off at each step — find your leaks</p>
          </div>
          <span className={periodChip}>Last 60 days</span>
        </div>
        {funnelSteps[0].count === 0 ? (
          <p className="mt-4 text-sm text-[#8c9ab0]">No new signups in the last 60 days</p>
        ) : (
          <div className="mt-5 space-y-4">
            {funnelSteps.map((step, i) => {
              const pctOfFirst = funnelSteps[0].count > 0 ? (step.count / funnelSteps[0].count) * 100 : 0
              const prevCount = i === 0 ? null : funnelSteps[i - 1].count
              const dropoffPct = prevCount && prevCount > 0
                ? Math.round(((prevCount - step.count) / prevCount) * 100)
                : null
              return (
                <div key={step.label}>
                  <div className="mb-1.5 flex items-baseline justify-between gap-3">
                    <span className="text-[13.5px] font-medium text-white">{step.label}</span>
                    <div className="flex items-baseline gap-3">
                      {dropoffPct != null && dropoffPct > 0 && (
                        <span className="text-[12px] font-semibold text-[#f3a29d]">−{dropoffPct}%</span>
                      )}
                      <span className="font-display text-[15px] font-bold tabular-nums text-white">{step.count}</span>
                    </div>
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-[#1b2b44]">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${pctOfFirst}%`,
                        background: step.color,
                        opacity: 1 - i * 0.15,
                      }}
                    />
                  </div>
                </div>
              )
            })}
            <div className="mt-2 grid grid-cols-1 gap-3 border-t border-white/[0.06] pt-4 sm:grid-cols-3">
              <div className="rounded-2xl border border-white/[0.06] bg-[#0b1524] px-4 py-3">
                <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8c9ab0]">Signup → child</p>
                <p className="mt-1 font-display text-xl font-extrabold tabular-nums text-white">
                  {funnel_signups > 0 ? Math.round((funnel_added_child / funnel_signups) * 100) : 0}%
                </p>
              </div>
              <div className="rounded-2xl border border-white/[0.06] bg-[#0b1524] px-4 py-3">
                <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8c9ab0]">Child → enrolment</p>
                <p className="mt-1 font-display text-xl font-extrabold tabular-nums text-white">
                  {funnel_added_child > 0 ? Math.round((funnel_enrolled / funnel_added_child) * 100) : 0}%
                </p>
              </div>
              <div className="rounded-2xl border border-white/[0.06] bg-[#0b1524] px-4 py-3">
                <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8c9ab0]">Enrolment → subscribed</p>
                <p className="mt-1 font-display text-xl font-extrabold tabular-nums text-white">
                  {funnel_enrolled > 0 ? Math.round((funnel_subscribed / funnel_enrolled) * 100) : 0}%
                </p>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* T7.5 — Cohort retention */}
      <section className={panel}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className={panelTitle}>Cohort Retention</h3>
            <p className={panelSub}>% of parents from each signup month who were still active in subsequent months</p>
          </div>
          <span className={periodChip}>Last 6 months</span>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[480px] text-xs">
            <thead>
              <tr>
                <th className="px-2 py-2 text-left text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8c9ab0]">Cohort</th>
                <th className="px-2 py-2 text-center text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8c9ab0]">Size</th>
                {cohortMonths.map((_, i) => (
                  <th key={i} className="px-2 py-2 text-center text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8c9ab0]">
                    M{i}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {cohortRows.map((row) => (
                <tr key={row.cohortKey} className="border-t border-white/[0.04]">
                  <td className="whitespace-nowrap px-2 py-2 text-[12.5px] font-medium text-white">{row.label}</td>
                  <td className="px-2 py-2 text-center tabular-nums text-[#a9b6ca]">{row.size || '—'}</td>
                  {row.retention.map((v, i) => {
                    if (v == null) {
                      return <td key={i} className="px-1 py-2"><div className="h-8 rounded-[8px] bg-white/[0.015]" /></td>
                    }
                    return (
                      <td key={i} className="px-1 py-2">
                        <div
                          className="flex h-8 items-center justify-center rounded-[8px] font-display text-[12px] font-bold tabular-nums"
                          style={{ background: heatCyan(v), color: heatText(v) }}
                        >
                          {v}%
                        </div>
                      </td>
                    )
                  })}
                </tr>
              ))}
              {cohortRows.every((r) => r.size === 0) && (
                <tr>
                  <td colSpan={cohortMonths.length + 2} className="py-6 text-center text-[#8c9ab0]">
                    No cohort data yet — parents need to sign up over multiple months for this table to populate
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-[11.5px] text-[#8c9ab0]">
          M0 = signup month, M1 = one month later, etc. &quot;Active&quot; means at least one non-cancelled enrolment for any of the parent&apos;s children.
        </p>
      </section>

      {/* Recent Signups */}
      <section className={panel}>
        <h3 className={panelTitle}>Recent Signups</h3>
        <p className={panelSub}>Last 10 players who joined</p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-white/[0.06]">
                <th className={`${th} text-left`}>Player</th>
                <th className={`${th} text-left`}>Group</th>
                <th className={`${th} text-right`}>Joined</th>
              </tr>
            </thead>
            <tbody>
              {(recentPlayers || []).map((p) => {
                const name = (p as Record<string, unknown>).full_name as string ||
                  `${(p as Record<string, unknown>).first_name || ''} ${(p as Record<string, unknown>).last_name || ''}`.trim()
                const enrols = (p as Record<string, unknown>).enrolments as Array<{ group: { name: string } | null }> | null
                const groupName = enrols?.[0]?.group?.name || '—'
                return (
                  <tr key={p.id} className="border-b border-white/[0.04] last:border-b-0 hover:bg-white/[0.02]">
                    <td className="py-3 pr-3 font-medium text-white">{name}</td>
                    <td className="py-3 pr-3 text-[#a9b6ca]">{groupName}</td>
                    <td className="whitespace-nowrap py-3 text-right tabular-nums text-[#a9b6ca]">
                      {new Date(p.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                    </td>
                  </tr>
                )
              })}
              {(!recentPlayers || recentPlayers.length === 0) && (
                <tr>
                  <td colSpan={3} className="py-4 text-center text-[#8c9ab0]">No players yet</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}

/** One stat cell: 10px caps label, big number, small note. `inset` = a cell inside a panel. */
function MetricCard({ label, value, sub, tone, inset = false }: { label: string; value: string; sub: string; tone?: 'cyan' | 'green' | 'gold' | 'red'; inset?: boolean }) {
  const valueTone = tone === 'cyan' ? 'text-[#4ecde6]' : tone === 'green' ? 'text-[#7fd4ab]' : tone === 'gold' ? 'text-[#e2bc7a]' : tone === 'red' ? 'text-[#f3a29d]' : 'text-white'
  return (
    <div className={inset
      ? 'flex min-w-0 flex-col gap-2 rounded-2xl border border-white/[0.06] bg-[#0b1524] px-4 py-3.5'
      : 'flex min-w-0 flex-col gap-2.5 rounded-[18px] border border-white/[0.06] bg-[#0f1a2b] px-5 py-[18px] shadow-[0_18px_40px_rgba(0,0,0,0.32)]'}>
      <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8c9ab0]">{label}</p>
      <p className={`truncate font-display text-[26px] font-extrabold leading-none tracking-[-0.02em] tabular-nums sm:text-[30px] ${valueTone}`}>{value}</p>
      <p className="text-[12.5px] leading-snug text-[#8c9ab0]">{sub}</p>
    </div>
  )
}
