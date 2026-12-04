import { redirect } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import EmptyState from '@/components/EmptyState'
import type { UserRole } from '@/lib/types'
import AttendanceManager from './AttendanceManager'
import { MissedCard, MonthRateCard, StreaksCard, addDays, mondayOf, summariseRecent, ukToday } from './AttendanceSideCards'

export default async function AttendancePage() {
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

  if (!profile) redirect('/dashboard')

  const role = (profile?.role || 'parent') as UserRole
  const orgId = profile?.organisation_id || ''

  if (role === 'parent') return <ParentAttendance userId={user.id} />
  return <CoachAttendance orgId={orgId} />
}

async function ParentAttendance({ userId }: { userId: string }) {
  const supabase = await createClient()

  const { data: players } = await supabase
    .from('players')
    .select('id, first_name, last_name')
    .eq('parent_id', userId)

  const playerIds = (players || []).map((p) => p.id)

  const { data: attendance } = await supabase
    .from('attendance')
    .select(`
      *,
      player:players(first_name, last_name),
      group:training_groups(name)
    `)
    .in('player_id', playerIds.length > 0 ? playerIds : ['none'])
    .order('session_date', { ascending: false })
    .limit(50)

  const totalSessions = (attendance || []).length
  const present = (attendance || []).filter((a) => a.present).length
  const rate = totalSessions > 0 ? Math.round((present / totalSessions) * 100) : 0

  // ─── Compute streaks per player/group ───
  type StreakKey = string
  const streakMap = new Map<StreakKey, { name: string; group: string; playerId: string; streak: number; absenceStreak: number }>()

  // Group attendance by player+group, sorted by date descending (already sorted)
  const byPlayerGroup = new Map<StreakKey, typeof attendance>()
  for (const a of attendance || []) {
    const player = a.player as unknown as { first_name: string; last_name: string }
    const group = a.group as unknown as { name: string }
    const key = `${a.player_id}__${a.group_id}`
    if (!byPlayerGroup.has(key)) {
      byPlayerGroup.set(key, [])
      streakMap.set(key, {
        name: `${player?.first_name || ''} ${player?.last_name || ''}`.trim(),
        group: group?.name || '',
        playerId: a.player_id,
        streak: 0,
        absenceStreak: 0,
      })
    }
    byPlayerGroup.get(key)!.push(a)
  }

  for (const [key, records] of byPlayerGroup) {
    const info = streakMap.get(key)!
    // Records are already date-descending — count consecutive present from most recent
    let streak = 0
    for (const r of records!) {
      if (r.present) streak++
      else break
    }
    info.streak = streak

    // Count consecutive absences from most recent
    let absenceStreak = 0
    for (const r of records!) {
      if (!r.present) absenceStreak++
      else break
    }
    info.absenceStreak = absenceStreak
  }

  const absenceAlerts = [...streakMap.values()].filter((s) => s.absenceStreak >= 3)
  const bestStreaks = [...streakMap.values()].filter((s) => s.streak >= 2).sort((a, b) => b.streak - a.streak)

  const parentSummary = summariseRecent(
    (attendance || []).map((a) => ({
      player_id: a.player_id as string,
      group_id: (a.group_id as string | null) ?? null,
      session_date: String(a.session_date).slice(0, 10),
      present: !!a.present,
    })),
    ukToday(),
  )
  const statTile = 'flex flex-col gap-1.5 rounded-[18px] border border-white/[0.06] bg-[#0f1a2b] px-4 py-4 shadow-[0_18px_40px_rgba(0,0,0,0.32)] sm:px-5'

  return (
    <div className="bg-[#080e18] -m-6 lg:-m-8 px-4 py-6 sm:p-6 lg:p-8 min-h-screen text-[#f2f5fb]">
    <div className="mx-auto w-full max-w-[1400px] space-y-6">
      <div>
        <h1 className="font-display text-[28px] font-extrabold tracking-[-0.02em] text-white sm:text-[32px]">Attendance</h1>
        <p className="mt-1 text-sm text-[#a9b6ca]">Every session your children have been marked for.</p>
      </div>

      {/* Absence alerts */}
      {absenceAlerts.length > 0 && (
        <div className="space-y-2">
          {absenceAlerts.map((alert) => (
            <div
              key={`${alert.playerId}-${alert.group}`}
              className="flex items-center justify-between gap-3 rounded-[14px] border border-[rgba(224,115,109,0.28)] bg-[#0f1a2b] px-4 py-3"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <svg className="h-5 w-5 shrink-0 text-[#f3a29d]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L4.082 16.5c-.77.833.192 2.5 1.732 2.5z" />
                </svg>
                <span className="text-sm font-medium text-[#f3a29d]">
                  {alert.name} has missed {alert.absenceStreak} sessions in a row
                  {alert.group ? ` (${alert.group})` : ''}
                </span>
              </div>
              <Link
                href={`/dashboard/players?search=${encodeURIComponent(alert.name)}`}
                className="ml-3 whitespace-nowrap text-[13px] font-semibold text-[#4ecde6] hover:text-[#8fe3f2]"
              >
                View Profile &rarr;
              </Link>
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-3 gap-3 sm:gap-4">
        <div className={statTile}>
          <span className="text-[12px] font-medium text-[#a9b6ca] sm:text-[13px]">Sessions</span>
          <span className="font-display text-[26px] font-extrabold leading-none tabular-nums text-white sm:text-[30px]">{totalSessions}</span>
        </div>
        <div className={statTile}>
          <span className="text-[12px] font-medium text-[#a9b6ca] sm:text-[13px]">Present</span>
          <span className="font-display text-[26px] font-extrabold leading-none tabular-nums text-[#7fd4ab] sm:text-[30px]">{present}</span>
        </div>
        <div className={statTile}>
          <span className="text-[12px] font-medium text-[#a9b6ca] sm:text-[13px]">Rate</span>
          <span className="font-display text-[26px] font-extrabold leading-none tabular-nums text-[#4ecde6] sm:text-[30px]">{rate}%</span>
        </div>
      </div>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0">
          {(attendance || []).length === 0 ? (
            <div className="rounded-[20px] border border-white/[0.06] bg-[#0f1a2b] shadow-[0_18px_40px_rgba(0,0,0,0.32)]">
              <EmptyState message="No attendance records yet." />
            </div>
          ) : (
            <section className="rounded-[20px] border border-white/[0.06] bg-[#0f1a2b] px-4 pb-3 pt-5 shadow-[0_18px_40px_rgba(0,0,0,0.32)] sm:px-[26px]">
              <h2 className="font-display text-[21px] font-extrabold tracking-[-0.01em] text-white">Recent Sessions</h2>
              <div className="mt-3 flex flex-col">
                {(attendance || []).map((a) => {
                  const key = `${a.player_id}__${a.group_id}`
                  const info = streakMap.get(key)
                  const pl = a.player as unknown as { first_name: string; last_name: string }
                  const grp = a.group as unknown as { name: string }
                  return (
                    <div key={a.id} className="flex items-center gap-3 border-t border-white/[0.05] py-3">
                      <span className="w-[60px] shrink-0 text-[12.5px] tabular-nums text-[#8c9ab0]">
                        {new Date(a.session_date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                      </span>
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="truncate text-[14.5px] font-semibold text-white">
                          {pl?.first_name} {pl?.last_name}
                        </span>
                        <span className="truncate text-xs text-[#8c9ab0]">
                          {grp?.name}
                          {info && info.streak > 0 && <span className="text-[#e2bc7a]"> · {info.streak} in a row</span>}
                        </span>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${
                          a.present
                            ? 'bg-[rgba(103,199,154,0.13)] text-[#7fd4ab]'
                            : 'bg-[rgba(194,90,84,0.16)] text-[#f3a29d]'
                        }`}
                      >
                        {a.present ? 'Present' : 'Absent'}
                      </span>
                    </div>
                  )
                })}
              </div>
            </section>
          )}
        </div>

        <aside className="flex flex-col gap-4">
          <MonthRateCard title="Attendance this month" summary={parentSummary} emptyText="No sessions marked yet this month" />
          <StreaksCard
            items={bestStreaks.slice(0, 5).map((s) => ({ key: `${s.playerId}-${s.group}`, name: s.name, cls: s.group, n: s.streak }))}
          />
        </aside>
      </div>
    </div>
    </div>
  )
}

async function CoachAttendance({ orgId }: { orgId: string }) {
  const supabase = await createClient()

  // P2 Trial Funnel Reliability — surface trial guests above enrolled
  // players so the coach knows who else will be at the session. Window
  // covers ±60 days so a guest booked for the next session shows even
  // if the academy is browsing back through past sessions. The client
  // filters by selected group + date.
  const trialWindowStart = new Date(Date.now() - 60 * 24 * 3600 * 1000).toISOString().split('T')[0]
  // No upper limit: every upcoming trial shows, however far ahead (Rosa Sports' 3 Feb trials, John 22 Nov 2026).

  // Dec 2026 premium look — one light read of the last five weeks of marks
  // (this org only) for the side cards: this month's rate, weekly bars,
  // "missed 2 in a row", streaks, and which classes are already marked.
  const today = ukToday()
  const monthStart = `${today.slice(0, 7)}-01`
  const fiveWeeksBack = addDays(mondayOf(today), -28)
  const recentSince = monthStart < fiveWeeksBack ? monthStart : fiveWeeksBack

  const [{ data: groups }, { data: players }, { data: enrolments }, { data: trials }, { data: recentRows }] = await Promise.all([
    supabase
      .from('training_groups')
      .select('id, name, day_of_week, time_slot, location')
      .eq('organisation_id', orgId)
      .order('day_of_week', { nullsFirst: false })
      .order('name'),
    supabase
      .from('players')
      .select('id, first_name, last_name, age_group, parent_id')
      .eq('organisation_id', orgId)
      .order('first_name'),
    supabase
      .from('enrolments')
      .select('group_id, player_id')
      .eq('organisation_id', orgId)
      .eq('status', 'active'),
    supabase
      .from('trial_bookings')
      .select('id, training_group_id, parent_name, parent_email, parent_phone, child_name, child_age, preferred_date, status')
      .eq('organisation_id', orgId)
      .in('status', ['pending', 'confirmed'])
      .gte('preferred_date', trialWindowStart)
      .order('preferred_date'),
    supabase
      .from('attendance')
      .select('player_id, group_id, session_date, present')
      .eq('organisation_id', orgId)
      .gte('session_date', recentSince)
      .order('session_date', { ascending: false }),
  ])

  // Build a group_id -> [player_id] map so the manager only shows enrolled players
  const enrolmentMap: Record<string, string[]> = {}
  for (const e of enrolments || []) {
    if (!e.group_id || !e.player_id) continue
    if (!enrolmentMap[e.group_id]) enrolmentMap[e.group_id] = []
    enrolmentMap[e.group_id].push(e.player_id)
  }

  const summary = summariseRecent(
    (recentRows || []).map((r) => ({
      player_id: r.player_id as string,
      group_id: (r.group_id as string | null) ?? null,
      session_date: String(r.session_date).slice(0, 10),
      present: !!r.present,
    })),
    today,
  )

  const playerById = new Map((players || []).map((p) => [p.id as string, p]))
  const groupById = new Map((groups || []).map((g) => [g.id as string, g]))
  const isEnrolled = (playerId: string, groupId: string) => (enrolmentMap[groupId] || []).includes(playerId)
  const fullName = (p: { first_name: string; last_name: string | null }) => `${p.first_name || ''} ${p.last_name || ''}`.trim()

  // Only players still on the class (active enrolment) count for the lists.
  const liveRuns = summary.runs.filter((r) => playerById.has(r.playerId) && isEnrolled(r.playerId, r.groupId))

  const missed = liveRuns
    .filter((r) => r.absences >= 2)
    .sort((a, b) => b.lastDate.localeCompare(a.lastDate) || b.absences - a.absences)
    .map((r) => {
      const p = playerById.get(r.playerId)!
      return {
        key: `${r.playerId}-${r.groupId}`,
        name: fullName(p),
        cls: groupById.get(r.groupId)?.name || '',
        href: p.parent_id ? `/dashboard/messages?to=${p.parent_id}` : '/dashboard/messages',
        linkLabel: 'Message',
      }
    })

  const streaks = liveRuns
    .filter((r) => r.streak >= 2)
    .sort((a, b) => b.streak - a.streak)
    .slice(0, 5)
    .map((r) => ({
      key: `${r.playerId}-${r.groupId}`,
      name: fullName(playerById.get(r.playerId)!),
      cls: groupById.get(r.groupId)?.name || '',
      n: r.streak,
    }))

  // Per class, each player's current run — shown as the small note on the register.
  const runsByGroup: Record<string, Record<string, { streak: number; absences: number }>> = {}
  for (const r of summary.runs) {
    if (!runsByGroup[r.groupId]) runsByGroup[r.groupId] = {}
    runsByGroup[r.groupId][r.playerId] = { streak: r.streak, absences: r.absences }
  }

  const todayLabel = new Date(`${today}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
  const todayWeekday = todayLabel.split(' ')[0].toLowerCase()
  const classesToday = (groups || []).filter((g) => (g.day_of_week || '').trim().toLowerCase() === todayWeekday).length

  const headerBtn = 'inline-flex h-11 items-center gap-2 rounded-[11px] border border-white/[0.12] px-4 text-sm font-medium text-[#f2f5fb] transition-colors hover:border-[#4ecde6] whitespace-nowrap'

  return (
    <div className="bg-[#080e18] -m-6 lg:-m-8 px-4 py-6 sm:p-6 lg:p-8 min-h-screen text-[#f2f5fb]">
      <div className="mx-auto w-full max-w-[1400px] space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-[28px] font-extrabold tracking-[-0.02em] text-white sm:text-[32px]">Attendance</h1>
            <p className="mt-1 text-sm text-[#a9b6ca]">
              {todayLabel} · {classesToday === 0 ? 'no classes today' : `${classesToday} ${classesToday === 1 ? 'class' : 'classes'} today`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Link href="/dashboard/attendance/insights" className={headerBtn}>
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></svg>
              Insights
            </Link>
            <Link href="/dashboard/attendance/register" className={headerBtn}>
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 8V3h10v5M7 17H4v-7h16v7h-3M7 14h10v7H7z" /></svg>
              Print register
            </Link>
          </div>
        </div>

        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="min-w-0 space-y-4">
            <AttendanceManager
              groups={groups || []}
              players={(players || []).map((p) => ({ id: p.id, first_name: p.first_name, last_name: p.last_name, age_group: p.age_group }))}
              enrolmentMap={enrolmentMap}
              orgId={orgId}
              runsByGroup={runsByGroup}
              markedByGroupDate={summary.byGroupDate}
              trials={(trials || []).map(t => ({
                id: t.id,
                group_id: t.training_group_id,
                child_name: t.child_name,
                child_age: t.child_age,
                parent_name: t.parent_name,
                parent_email: t.parent_email,
                parent_phone: t.parent_phone,
                preferred_date: t.preferred_date,
                status: t.status,
              }))}
            />

            <p className="text-center text-xs text-[#8c9ab0]">
              Coach tip: use <strong className="text-[#c4cfdf]">Mark all present</strong> first, then tap <strong className="text-[#c4cfdf]">Absent</strong> on any no-shows. Faster than tapping every player.
            </p>
          </div>

          <aside className="flex flex-col gap-4">
            <MonthRateCard title="Attendance this month" summary={summary} emptyText="No sessions marked yet this month" />
            <MissedCard items={missed} moreHref="/dashboard/attendance/insights" />
            <StreaksCard items={streaks} note="Sessions in a row, last five weeks" />
          </aside>
        </div>
      </div>
    </div>
  )
}
