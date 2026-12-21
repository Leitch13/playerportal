import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import Card from '@/components/Card'
import type { UserRole } from '@/lib/types'
import RevenueChart from './RevenueChart'
import GrowthChart from './GrowthChart'
import { sumOverdue } from '@/lib/dashboard-metrics'

export default async function ReportsPage() {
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

  const role = (profile?.role || 'parent') as UserRole
  // Owners only: this page shows the academy's income and which families owe money.
  if (role !== 'admin') redirect('/dashboard')

  // CRITICAL: scope every aggregate to the admin's own org. Without these
  // explicit filters, super-admins (who bypass RLS) see every academy's
  // players, payments, attendance, subscriptions etc rolled into their
  // reports — a major cross-tenant data leak.
  const orgId = profile?.organisation_id as string | undefined
  if (!orgId) redirect('/dashboard')

  // ─── Gather all stats ───
  const { data: players } = await supabase
    // players_active (migration 109): growth charts and per-player rollups
    // describe who is here now. Counting archived duplicates inflated one
    // academy's figures by 33%.
    .from('players_active')
    .select('id, first_name, last_name, age_group, parent_id, position, created_at')
    .eq('organisation_id', orgId)

  const { data: attendance } = await supabase
    .from('attendance')
    .select('player_id, present, session_date')
    .eq('organisation_id', orgId)

  const { data: payments } = await supabase
    .from('payments')
    .select('parent_id, amount, amount_paid, status, created_at, paid_date, due_date')
    .eq('organisation_id', orgId)

  const { data: reviews } = await supabase
    .from('progress_reviews')
    .select('player_id, attitude, effort, technical_quality, game_understanding, confidence, physical_movement, review_date')
    .eq('organisation_id', orgId)

  const { data: groups } = await supabase
    .from('training_groups')
    .select('id, name')
    .eq('organisation_id', orgId)

  const { data: enrolments } = await supabase
    .from('enrolments')
    .select('player_id, group_id, status, enrolled_at')
    .eq('organisation_id', orgId)
    .eq('status', 'active')

  const { data: parents } = await supabase
    .from('profiles')
    .select('id, full_name, created_at')
    .eq('organisation_id', orgId)
    .eq('role', 'parent')

  const { data: subscriptions } = await supabase
    .from('subscriptions')
    .select('id, status, created_at, plan:subscription_plans(amount)')
    .eq('organisation_id', orgId)

  // ─── Attendance Report ───
  const playerAttendance = (players || []).map((p) => {
    const records = (attendance || []).filter((a) => a.player_id === p.id)
    const total = records.length
    const present = records.filter((a) => a.present).length
    const rate = total > 0 ? Math.round((present / total) * 100) : 0
    return { ...p, total, present, absent: total - present, rate }
  }).sort((a, b) => b.rate - a.rate)

  // ─── Payment Summary ───
  const totalDue = (payments || []).reduce((s, p) => s + Number(p.amount), 0)
  const totalCollected = (payments || []).reduce((s, p) => s + Number(p.amount_paid || 0), 0)
  const totalOutstanding = totalDue - totalCollected
  // Same overdue rule as the dashboard home (due date + the academy's grace days),
  // so the two pages always show the same figure.
  const { data: orgPolicy } = await supabase
    .from('organisations')
    .select('late_payment_grace_days')
    .eq('id', orgId)
    .single()
  const graceDays = Number(orgPolicy?.late_payment_grace_days ?? 0) || 0
  const overdueAmount = sumOverdue(
    (payments || []).filter((p) => ['unpaid', 'partial', 'overdue'].includes(p.status)),
    graceDays,
  ).amount

  // ─── Revenue by Month (last 6 months) ───
  const monthlyRevenue: { label: string; collected: number; due: number }[] = []
  for (let i = 5; i >= 0; i--) {
    const d = new Date()
    d.setMonth(d.getMonth() - i)
    const monthLabel = d.toLocaleDateString('en-GB', { month: 'short', year: '2-digit' })
    const monthStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`

    const monthPayments = (payments || []).filter((p) => {
      const created = p.created_at?.substring(0, 7)
      return created === monthStr
    })

    const collected = monthPayments.reduce((s, p) => s + Number(p.amount_paid || 0), 0)
    const due = monthPayments.reduce((s, p) => s + Number(p.amount), 0)

    // The previous code only added current-month subscription revenue when
    // i === 0, so the historical revenue chart understated every month
    // before this one. We just show actual collected payments per month;
    // subscription "expected" amounts already arrive via webhook → payments
    // table on each renewal, so summing payments by month is correct.
    monthlyRevenue.push({
      label: monthLabel,
      collected,
      due,
    })
  }

  // ─── Player Growth (last 6 months) ───
  const playerGrowth: { label: string; value: number }[] = []
  for (let i = 5; i >= 0; i--) {
    const d = new Date()
    d.setMonth(d.getMonth() - i)
    const monthEnd = new Date(d.getFullYear(), d.getMonth() + 1, 0).toISOString()
    const count = (players || []).filter((p) => p.created_at && p.created_at <= monthEnd).length
    playerGrowth.push({
      label: d.toLocaleDateString('en-GB', { month: 'short' }),
      value: count,
    })
  }

  // Per-parent payment summary
  const parentPayments = (parents || []).map((parent) => {
    const pPayments = (payments || []).filter((p) => p.parent_id === parent.id)
    const due = pPayments.reduce((s, p) => s + Number(p.amount), 0)
    const paid = pPayments.reduce((s, p) => s + Number(p.amount_paid || 0), 0)
    return { ...parent, due, paid, outstanding: due - paid, hasOverdue: pPayments.some((p) => p.status === 'overdue') }
  }).filter((p) => p.due > 0).sort((a, b) => b.outstanding - a.outstanding)

  // ─── Group Sizes ───
  const groupStats = (groups || []).map((g) => {
    const count = (enrolments || []).filter((e) => e.group_id === g.id).length
    return { ...g, count }
  }).sort((a, b) => b.count - a.count)

  // ─── Average Scores ───
  const scoreCategories = ['attitude', 'effort', 'technical_quality', 'game_understanding', 'confidence', 'physical_movement'] as const
  const playerScores = (players || []).map((p) => {
    const pReviews = (reviews || []).filter((r) => r.player_id === p.id)
    if (pReviews.length === 0) return null
    const latestReview = pReviews.sort((a, b) => b.review_date.localeCompare(a.review_date))[0]
    const avg = scoreCategories.reduce((sum, cat) => sum + Number(latestReview[cat]), 0) / scoreCategories.length
    return { ...p, avg: Math.round(avg * 10) / 10, reviewCount: pReviews.length }
  }).filter(Boolean).sort((a, b) => (b?.avg || 0) - (a?.avg || 0)) as Array<{ first_name: string; last_name: string; avg: number; reviewCount: number }>

  // ─── Subscription Stats ───
  const activeSubs = (subscriptions || []).filter((s) => s.status === 'active')
  const monthlyRecurring = activeSubs.reduce((sum, s) => {
    const plan = s.plan as unknown as { amount: number } | null
    return sum + (plan ? Number(plan.amount) : 0)
  }, 0)

  // ─── Attendance rate over time ───
  const attendanceOverTime: { label: string; value: number }[] = []
  for (let i = 5; i >= 0; i--) {
    const d = new Date()
    d.setMonth(d.getMonth() - i)
    const monthStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    const monthRecords = (attendance || []).filter((a) => a.session_date?.substring(0, 7) === monthStr)
    const total = monthRecords.length
    const present = monthRecords.filter((a) => a.present).length
    const rate = total > 0 ? Math.round((present / total) * 100) : 0
    attendanceOverTime.push({
      label: d.toLocaleDateString('en-GB', { month: 'short' }),
      value: rate,
    })
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Reports & Analytics</h1>

      {/* Overview stats */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <Card>
          <div className="text-center">
            <div className="text-2xl font-bold text-[#eef2f9]">{(players || []).length}</div>
            <div className="text-xs text-[#93a2ba]">Total Players</div>
          </div>
        </Card>
        <Card>
          <div className="text-center">
            <div className="text-2xl font-bold text-accent">&pound;{totalCollected.toFixed(0)}</div>
            <div className="text-xs text-[#93a2ba]">Collected</div>
          </div>
        </Card>
        <Card>
          <div className="text-center">
            <div className={`text-2xl font-bold ${totalOutstanding > 0 ? 'text-warning' : 'text-accent'}`}>&pound;{totalOutstanding.toFixed(0)}</div>
            <div className="text-xs text-[#93a2ba]">Outstanding</div>
          </div>
        </Card>
        <Card>
          <div className="text-center">
            <div className={`text-2xl font-bold ${overdueAmount > 0 ? 'text-danger' : 'text-accent'}`}>&pound;{overdueAmount.toFixed(0)}</div>
            <div className="text-xs text-[#93a2ba]">Overdue</div>
          </div>
        </Card>
        <Card>
          <div className="text-center">
            <div className="text-2xl font-bold text-accent">&pound;{monthlyRecurring.toFixed(0)}</div>
            <div className="text-xs text-[#93a2ba]">Monthly Recurring</div>
          </div>
        </Card>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card title="Revenue (Last 6 Months)">
          <RevenueChart months={monthlyRevenue} />
        </Card>

        <Card title="Growth Trends">
          <div className="space-y-6">
            <GrowthChart data={playerGrowth} title="Player Growth" />
            <GrowthChart data={attendanceOverTime} title="Attendance Rate %" />
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Attendance Report */}
        <Card title="Attendance by Player">
          {playerAttendance.length === 0 ? (
            <p className="text-sm text-[#93a2ba]">No attendance data yet.</p>
          ) : (
            <div className="overflow-x-auto max-h-80 overflow-y-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-[#142236] text-[#93a2ba]">
                  <tr className="border-b border-[#1d2c42]">
                    <th className="text-left py-1.5 font-medium">Player</th>
                    <th className="text-center py-1.5 font-medium">Sessions</th>
                    <th className="text-center py-1.5 font-medium">Present</th>
                    <th className="text-center py-1.5 font-medium">Rate</th>
                  </tr>
                </thead>
                <tbody>
                  {playerAttendance.map((p) => (
                    <tr key={p.id} className="border-b border-[#1d2c42] last:border-0">
                      <td className="py-1.5">{p.first_name} {p.last_name}</td>
                      <td className="py-1.5 text-center">{p.total}</td>
                      <td className="py-1.5 text-center">{p.present}</td>
                      <td className="py-1.5 text-center">
                        <div className="flex items-center gap-2 justify-center">
                          <div className="w-12 bg-[#142236] rounded-full h-1.5">
                            <div
                              className={`h-1.5 rounded-full ${p.rate >= 80 ? 'bg-accent' : p.rate >= 50 ? 'bg-warning' : 'bg-danger'}`}
                              style={{ width: `${p.rate}%` }}
                            />
                          </div>
                          <span className={`font-medium ${p.rate >= 80 ? 'text-accent' : p.rate >= 50 ? 'text-warning' : 'text-danger'}`}>
                            {p.rate}%
                          </span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        {/* Payment Report by Parent */}
        <Card title="Payments by Family">
          {parentPayments.length === 0 ? (
            <p className="text-sm text-[#93a2ba]">No payment data yet.</p>
          ) : (
            <div className="overflow-x-auto max-h-80 overflow-y-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-[#142236] text-[#93a2ba]">
                  <tr className="border-b border-[#1d2c42]">
                    <th className="text-left py-1.5 font-medium">Parent</th>
                    <th className="text-right py-1.5 font-medium">Due</th>
                    <th className="text-right py-1.5 font-medium">Paid</th>
                    <th className="text-right py-1.5 font-medium">Owed</th>
                  </tr>
                </thead>
                <tbody>
                  {parentPayments.map((p) => (
                    <tr key={p.id} className={`border-b border-[#1d2c42] last:border-0 ${p.hasOverdue ? 'bg-[#e0736d]/10' : ''}`}>
                      <td className="py-1.5">
                        {p.full_name}
                        {p.hasOverdue && <span className="text-xs text-danger ml-1">OVERDUE</span>}
                      </td>
                      <td className="py-1.5 text-right">&pound;{p.due.toFixed(0)}</td>
                      <td className="py-1.5 text-right text-accent">&pound;{p.paid.toFixed(0)}</td>
                      <td className="py-1.5 text-right font-medium">
                        <span className={p.outstanding > 0 ? 'text-warning' : 'text-accent'}>
                          &pound;{p.outstanding.toFixed(0)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        {/* Group Sizes */}
        <Card title="Group Sizes">
          {groupStats.length === 0 ? (
            <p className="text-sm text-[#93a2ba]">No groups yet.</p>
          ) : (
            <div className="space-y-2">
              {groupStats.map((g) => (
                <div key={g.id} className="flex items-center justify-between">
                  <span className="text-sm font-medium">{g.name}</span>
                  <div className="flex items-center gap-2">
                    <div className="w-32 bg-[#142236] rounded-full h-2">
                      <div
                        className="h-2 rounded-full bg-[#4ecde6] transition-all"
                        style={{ width: `${Math.min(100, (g.count / Math.max(...groupStats.map((gs) => gs.count), 1)) * 100)}%` }}
                      />
                    </div>
                    <span className="text-sm font-bold text-[#eef2f9] w-8 text-right">{g.count}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Player Scores */}
        <Card title="Player Scores (Latest Review)">
          {playerScores.length === 0 ? (
            <p className="text-sm text-[#93a2ba]">No reviews yet.</p>
          ) : (
            <div className="overflow-x-auto max-h-80 overflow-y-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-[#142236] text-[#93a2ba]">
                  <tr className="border-b border-[#1d2c42]">
                    <th className="text-left py-1.5 font-medium">Player</th>
                    <th className="text-center py-1.5 font-medium">Avg Score</th>
                    <th className="text-center py-1.5 font-medium">Reviews</th>
                  </tr>
                </thead>
                <tbody>
                  {playerScores.map((p, i) => (
                    <tr key={i} className="border-b border-[#1d2c42] last:border-0">
                      <td className="py-1.5">{p.first_name} {p.last_name}</td>
                      <td className="py-1.5 text-center">
                        <span className={`font-bold ${p.avg >= 4 ? 'text-accent' : p.avg >= 3 ? 'text-[#eef2f9]' : 'text-warning'}`}>
                          {p.avg}
                        </span>
                      </td>
                      <td className="py-1.5 text-center text-[#93a2ba]">{p.reviewCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}
