'use client'

import { useState, useEffect, useMemo } from 'react'
import Link from 'next/link'
import { PALETTE_ICON_PATHS } from '@/components/ui/PaletteIcon'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

interface Group {
  id: string
  name: string
  day_of_week: string | null
  time_slot: string | null
  location: string | null
}

interface Player {
  id: string
  first_name: string
  last_name: string
  age_group: string | null
}

interface EnrolmentMap {
  // group_id -> array of player IDs enrolled in that group
  [groupId: string]: string[]
}

// P2 Trial Funnel Reliability — trial guests surfaced above enrolled
// players for the selected group + date. No attendance row is created
// for trials (they're not in `players`); the row is informational so
// the coach knows to expect them.
interface TrialGuest {
  id: string
  group_id: string | null
  child_name: string
  child_age: number | null
  parent_name: string
  parent_email: string
  parent_phone: string | null
  preferred_date: string | null
  status: string
}

type AttendanceState = 'present' | 'absent' | 'unmarked'

// Dec 2026 premium look — display helpers only.
const AVATAR_COLOURS = ['#0e5f72', '#1c3d6b', '#3b2f6b', '#5a3b1c', '#1f5a45']
function avatarColour(name: string): string {
  let h = 0
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0
  return AVATAR_COLOURS[h % AVATAR_COLOURS.length]
}

/** "17:30" / "5:30pm" -> minutes after midnight, or null if unreadable. */
function slotMinutes(slot: string | null): number | null {
  const m = (slot || '').trim().toLowerCase().match(/^(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?/)
  if (!m) return null
  let h = Number(m[1])
  const min = Number(m[2] || 0)
  if (m[3] === 'pm' && h < 12) h += 12
  if (m[3] === 'am' && h === 12) h = 0
  return h > 23 || min > 59 ? null : h * 60 + min
}

function slotParts(slot: string | null): { time: string; ampm: string } {
  const mins = slotMinutes(slot)
  if (mins === null) return { time: (slot || '').trim() || '—', ampm: '' }
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return { time: `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')}`, ampm: h < 12 ? 'am' : 'pm' }
}

function slotLabel(slot: string | null): string {
  const { time, ampm } = slotParts(slot)
  return slot ? `${time}${ampm}` : ''
}

function ukNow(): { date: string; minutes: number } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date())
  const get = (t: string) => parts.find((x) => x.type === t)?.value || '00'
  return { date: `${get('year')}-${get('month')}-${get('day')}`, minutes: Number(get('hour')) * 60 + Number(get('minute')) }
}

function weekdayOf(ymd: string): string {
  return new Date(`${ymd}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' }).toLowerCase()
}

export default function AttendanceManager({
  groups,
  players,
  enrolmentMap,
  orgId,
  trials = [],
  runsByGroup = {},
  markedByGroupDate = {},
}: {
  groups: Group[]
  players: Player[]
  enrolmentMap: EnrolmentMap
  orgId: string
  trials?: TrialGuest[]
  // Display only: each player's current run per class, and present/total
  // already saved per `${group_id}|${session_date}` (last few weeks).
  runsByGroup?: Record<string, Record<string, { streak: number; absences: number }>>
  markedByGroupDate?: Record<string, { present: number; total: number }>
}) {
  const router = useRouter()
  const [groupId, setGroupId] = useState('')
  const [sessionDate, setSessionDate] = useState(
    new Date().toISOString().split('T')[0]
  )
  const [attendance, setAttendance] = useState<Record<string, AttendanceState>>({})
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState('')
  const [existingLoaded, setExistingLoaded] = useState(false)

  // Index players by ID for quick lookup
  const playerMap = useMemo(() => {
    const m = new Map<string, Player>()
    for (const p of players) m.set(p.id, p)
    return m
  }, [players])

  // Filter players to ONLY those enrolled in the selected group
  const enrolledPlayers = useMemo(() => {
    if (!groupId) return []
    const playerIds = enrolmentMap[groupId] || []
    return playerIds
      .map((id) => playerMap.get(id))
      .filter((p): p is Player => !!p)
      .sort((a, b) => a.first_name.localeCompare(b.first_name))
  }, [groupId, enrolmentMap, playerMap])

  // P2 — Trial guests for the selected group + date. Filtered client-side
  // off the prefetched list (60 days back, every upcoming one) so changing date is instant.
  const todaysTrials = useMemo(() => {
    if (!groupId || !sessionDate) return [] as TrialGuest[]
    return trials
      .filter(t => t.group_id === groupId && t.preferred_date === sessionDate)
      .sort((a, b) => a.child_name.localeCompare(b.child_name))
  }, [trials, groupId, sessionDate])

  // Live counts
  const counts = useMemo(() => {
    let present = 0
    let absent = 0
    let unmarked = 0
    for (const p of enrolledPlayers) {
      const state = attendance[p.id] || 'unmarked'
      if (state === 'present') present++
      else if (state === 'absent') absent++
      else unmarked++
    }
    return { present, absent, unmarked, total: enrolledPlayers.length }
  }, [attendance, enrolledPlayers])

  // Pre-fill from existing attendance records for this group+date
  useEffect(() => {
    if (!groupId || !sessionDate) {
      setExistingLoaded(false)
      return
    }
    async function loadExisting() {
      const supabase = createClient()
      const { data } = await supabase
        .from('attendance')
        .select('player_id, present')
        .eq('group_id', groupId)
        .eq('session_date', sessionDate)

      const next: Record<string, AttendanceState> = {}
      for (const row of data || []) {
        next[row.player_id] = row.present ? 'present' : 'absent'
      }
      setAttendance(next)
      setExistingLoaded(true)
    }
    loadExisting()
  }, [groupId, sessionDate])

  function setPlayerState(playerId: string, state: AttendanceState) {
    setAttendance((prev) => ({ ...prev, [playerId]: state }))
    setSuccess('')
  }

  function markAll(state: AttendanceState) {
    const next: Record<string, AttendanceState> = { ...attendance }
    for (const p of enrolledPlayers) next[p.id] = state
    setAttendance(next)
    setSuccess('')
  }

  function clearAll() {
    setAttendance({})
    setSuccess('')
  }

  async function handleSave() {
    if (!groupId) return
    if (counts.unmarked === counts.total) {
      alert('No attendance marked yet. Use "Mark all present" or tap each player.')
      return
    }
    setLoading(true)
    setSuccess('')

    const supabase = createClient()
    // Only save players that have been marked (present or absent)
    const records = enrolledPlayers
      .filter((p) => attendance[p.id] && attendance[p.id] !== 'unmarked')
      .map((p) => ({
        player_id: p.id,
        group_id: groupId,
        session_date: sessionDate,
        present: attendance[p.id] === 'present',
        organisation_id: orgId,
      }))

    const { error } = await supabase.from('attendance').upsert(records, {
      onConflict: 'player_id,group_id,session_date',
    })

    if (error) {
      alert('Save failed: ' + error.message)
    } else {
      setSuccess(`Saved · ${counts.present} present · ${counts.absent} absent`)
      router.refresh()
      setTimeout(() => setSuccess(''), 4000)
    }
    setLoading(false)
  }

  const selectedGroup = groups.find((g) => g.id === groupId)

  // Classes that run on the chosen session date's weekday, as tiles.
  const dayClasses = useMemo(() => {
    const wd = weekdayOf(sessionDate)
    return groups
      .filter((g) => (g.day_of_week || '').trim().toLowerCase() === wd)
      .sort((a, b) => (slotMinutes(a.time_slot) ?? 9999) - (slotMinutes(b.time_slot) ?? 9999) || a.name.localeCompare(b.name))
  }, [groups, sessionDate])

  const now = ukNow()
  function tileState(g: Group): { label: string; kind: 'now' | 'done' | 'due' | 'later' } {
    if (g.id === groupId) return { label: 'Marking now', kind: 'now' }
    const marked = markedByGroupDate[`${g.id}|${sessionDate}`]
    if (marked) return { label: `Done · ${marked.present}/${marked.total}`, kind: 'done' }
    const start = slotMinutes(g.time_slot)
    if (sessionDate < now.date || (sessionDate === now.date && start !== null && start <= now.minutes)) {
      return { label: 'To mark', kind: 'due' }
    }
    return { label: 'Later', kind: 'later' }
  }
  const pillClass = {
    now: 'bg-[#4ecde6] text-[#04141a]',
    done: 'bg-[rgba(103,199,154,0.13)] text-[#7fd4ab]',
    due: 'bg-[rgba(226,188,122,0.14)] text-[#e2bc7a]',
    later: 'bg-[#1b2b44] text-[#c4cfdf]',
  }

  const fieldClass = 'h-11 w-full rounded-[11px] border border-white/[0.08] bg-[#142236] px-3 text-sm text-[#f2f5fb] outline-none transition-colors focus:border-[#4ecde6]/60'
  const labelClass = 'mb-1.5 block text-xs font-medium text-[#8c9ab0]'
  const herePct = counts.total > 0 ? Math.round((counts.present / counts.total) * 100) : 0
  const groupRuns = (groupId && runsByGroup[groupId]) || {}
  const choiceBtn = 'h-10 min-w-[60px] rounded-[10px] px-3 text-[13px] font-semibold transition-colors sm:px-4'

  return (
    <div className="space-y-4">
      {/* Session picker: date, any class, and this day's classes as tiles */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[180px_minmax(0,1fr)]">
        <div>
          <label className={labelClass}>Session date</label>
          <input
            type="date"
            value={sessionDate}
            onChange={(e) => setSessionDate(e.target.value)}
            className={`${fieldClass} [color-scheme:dark]`}
          />
        </div>
        <div>
          <label className={labelClass}>Class</label>
          <select
            value={groupId}
            onChange={(e) => setGroupId(e.target.value)}
            className={fieldClass}
          >
            <option value="">— Choose a class —</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}{g.day_of_week ? ` · ${g.day_of_week}` : ''}{g.time_slot ? ` ${g.time_slot}` : ''}
              </option>
            ))}
          </select>
        </div>
      </div>

      {dayClasses.length > 0 && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 2xl:grid-cols-3">
          {dayClasses.map((g) => {
            const st = tileState(g)
            const { time, ampm } = slotParts(g.time_slot)
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => setGroupId(g.id)}
                aria-pressed={g.id === groupId}
                className={`flex items-center gap-3.5 rounded-2xl bg-[#0f1a2b] px-4 py-3.5 text-left transition-colors ${
                  g.id === groupId ? 'border-[1.5px] border-[#4ecde6]' : 'border border-white/[0.06] hover:border-white/[0.14]'
                }`}
              >
                <span className="flex h-[54px] w-[54px] shrink-0 flex-col items-center justify-center rounded-xl bg-[#142236]">
                  <span className="font-display text-[15px] font-extrabold tabular-nums leading-tight text-white">{time}</span>
                  {ampm && <span className="text-[10.5px] font-semibold text-[#8c9ab0]">{ampm}</span>}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate text-[14.5px] font-semibold text-white">{g.name}</span>
                  {g.location && <span className="truncate text-[12.5px] text-[#8c9ab0]">{g.location}</span>}
                </span>
                <span suppressHydrationWarning className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums ${pillClass[st.kind]}`}>
                  {st.label}
                </span>
              </button>
            )
          })}
        </div>
      )}

      <section className="rounded-[20px] border border-white/[0.06] bg-[#0f1a2b] shadow-[0_18px_40px_rgba(0,0,0,0.32)]">
        {/* Empty state: no group picked */}
        {!groupId && (
          <div className="p-8 text-center">
            <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-white/[0.07] bg-[#142236]"><svg className="h-6 w-6 text-[#8c9ab0]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6}>{PALETTE_ICON_PATHS['list']}</svg></span>
            <h3 className="font-display text-lg font-extrabold text-white mb-1">Pick a class to start</h3>
            <p className="text-sm text-[#a9b6ca]">
              {dayClasses.length > 0 ? 'Tap a class above, or choose any class from the list.' : 'Choose the class above to see your enrolled players.'}
            </p>
          </div>
        )}

        {groupId && selectedGroup && (
          <div className="flex flex-col gap-3.5 px-4 pt-5 sm:px-[26px] sm:pt-[22px]">
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
              <div className="flex min-w-0 flex-col gap-1">
                <h2 className="font-display text-[19px] font-extrabold tracking-[-0.01em] text-white sm:text-[21px]">{selectedGroup.name}</h2>
                <span className="text-[13px] text-[#8c9ab0]">
                  {[
                    slotLabel(selectedGroup.time_slot),
                    selectedGroup.location,
                    `${counts.total} ${counts.total === 1 ? 'player' : 'players'}${todaysTrials.length > 0 ? ` + ${todaysTrials.length} ${todaysTrials.length === 1 ? 'trial' : 'trials'}` : ''}`,
                  ].filter(Boolean).join(' · ')}
                </span>
              </div>
              <div className="flex items-center gap-2.5">
                {counts.total > 0 && (
                  <span className="font-display text-[26px] font-extrabold tabular-nums leading-none text-[#7fd4ab]">
                    {counts.present} <span className="text-[15px] text-[#8c9ab0]">/ {counts.total} here</span>
                  </span>
                )}
                <Link
                  href={`/dashboard/attendance/qr/${groupId}`}
                  title="QR check-in for this class"
                  aria-label="QR check-in for this class"
                  className="flex h-[38px] w-[38px] items-center justify-center rounded-[10px] border border-white/[0.08] bg-[#142236] text-[#c4cfdf] transition-colors hover:border-[#4ecde6] hover:text-white"
                >
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden="true"><path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2z" /></svg>
                </Link>
              </div>
            </div>
            {counts.total > 0 && (
              <>
                <div className="h-2 overflow-hidden rounded-lg bg-[#1b2b44]">
                  <div className="h-full rounded-lg bg-[#67c79a] transition-[width] duration-300" style={{ width: `${herePct}%` }} />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs text-[#8c9ab0] tabular-nums">
                    <strong className="text-[#7fd4ab]">{counts.present}</strong> here ·{' '}
                    <strong className="text-[#f3a29d]">{counts.absent}</strong> absent
                    {counts.unmarked > 0 && <> · <strong className="text-[#e2bc7a]">{counts.unmarked}</strong> to mark</>}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => markAll('present')}
                      className="h-[38px] rounded-[10px] border border-white/[0.08] bg-[#142236] px-3.5 text-[13px] font-medium text-[#f2f5fb] transition-colors hover:border-[#67c79a]/60"
                      title="Mark all as present"
                    >
                      Mark all present
                    </button>
                    <button
                      onClick={clearAll}
                      className="h-[38px] rounded-[10px] px-3 text-[13px] font-medium text-[#8c9ab0] transition-colors hover:text-white"
                      title="Clear all marks"
                    >
                      Reset
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* P2 Trial Funnel Reliability — Trial Guests for the selected
            group + date. Always rendered BEFORE the enrolled player list
            when groupId is selected. Read from trial_bookings only — no
            enrolment row is created, no attendance row is written. */}
        {groupId && todaysTrials.length > 0 && (
          <div className="mt-3 px-4 sm:px-[26px]" data-testid="trial-guests-section">
            <div className="flex items-center gap-2 border-t border-white/[0.05] pt-3 pb-1">
              <h3 className="text-xs font-semibold text-[#e2bc7a]">Trial Guests</h3>
              <span className="text-xs text-[#8c9ab0]">{todaysTrials.length} expected</span>
            </div>
            {todaysTrials.map(t => (
              <div
                key={t.id}
                data-testid="trial-guest-row"
                className="flex items-center gap-3 py-2.5"
              >
                <div
                  className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-full text-[13px] font-bold text-white ring-1 ring-[#e2bc7a]/40"
                  style={{ background: avatarColour(t.child_name) }}
                >
                  {t.child_name.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase()}
                </div>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate text-[14.5px] font-semibold text-white">
                    {t.child_name}
                    {t.child_age != null && <span className="ml-1.5 text-xs font-normal text-[#8c9ab0]">age {t.child_age}</span>}
                  </span>
                  <span className="truncate text-xs font-semibold text-[#e2bc7a]">
                    Trial · {t.status === 'confirmed' ? 'Confirmed' : 'Pending'}
                    <span className="font-normal text-[#8c9ab0]">
                      {' · '}Parent: <span className="text-[#c4cfdf]">{t.parent_name}</span>
                      {t.parent_phone && <> · <a href={`tel:${t.parent_phone}`} className="text-[#e2bc7a] hover:text-[#f0d4a3]">{t.parent_phone}</a></>}
                      {!t.parent_phone && t.parent_email && <> · {t.parent_email}</>}
                    </span>
                  </span>
                </div>
              </div>
            ))}
            <p className="pb-1 text-[11px] text-[#8c9ab0]">
              Trial guests aren&apos;t in the attendance table — mark them as Attended / No Show on the Trials page after the session.
            </p>
          </div>
        )}

        {/* Empty enrolment state */}
        {groupId && enrolledPlayers.length === 0 && (
          <div className="p-8 text-center">
            <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-white/[0.07] bg-[#142236]"><svg className="h-6 w-6 text-[#8c9ab0]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6}>{PALETTE_ICON_PATHS['parents']}</svg></span>
            <h3 className="font-display text-lg font-extrabold text-white mb-1">No players enrolled in this class</h3>
            <p className="text-sm text-[#a9b6ca]">Add players to this class first via Players → Enrol.</p>
          </div>
        )}

        {/* Player list */}
        {groupId && enrolledPlayers.length > 0 && (
          <>
            <div className="mt-2 flex flex-col px-4 sm:px-[26px]">
              {enrolledPlayers.map((p) => {
                const state = attendance[p.id] || 'unmarked'
                const fullName = `${p.first_name} ${p.last_name || ''}`.trim()
                const run = groupRuns[p.id]
                const missedRun = run && run.absences >= 2
                return (
                  <div key={p.id} className="flex items-center gap-3 border-t border-white/[0.05] py-2.5 sm:gap-3.5">
                    <div
                      className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-full text-[13px] font-bold text-white"
                      style={{ background: avatarColour(fullName) }}
                    >
                      {(p.first_name || '')[0]}{(p.last_name || '')[0]}
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="truncate text-[14.5px] font-semibold text-white">{fullName}</span>
                      {(p.age_group || (run && (run.streak >= 2 || missedRun))) && (
                        <span className="truncate text-xs text-[#8c9ab0]">
                          {p.age_group}
                          {p.age_group && run && (run.streak >= 2 || missedRun) ? ' · ' : ''}
                          {missedRun ? (
                            <span className="text-[#f3a29d]">Missed {run.absences} in a row</span>
                          ) : run && run.streak >= 2 ? (
                            <span>{run.streak} in a row</span>
                          ) : null}
                        </span>
                      )}
                    </div>

                    {/* Here / Absent */}
                    <div className="flex shrink-0 gap-1.5">
                      <button
                        onClick={() => setPlayerState(p.id, 'present')}
                        className={`${choiceBtn} ${
                          state === 'present'
                            ? 'bg-[#67c79a] text-[#04141a]'
                            : 'border border-white/[0.09] bg-transparent text-[#8c9ab0] hover:text-[#7fd4ab]'
                        }`}
                        aria-label={`Mark ${p.first_name} present`}
                        aria-pressed={state === 'present'}
                      >Here</button>
                      <button
                        onClick={() => setPlayerState(p.id, 'absent')}
                        className={`${choiceBtn} ${
                          state === 'absent'
                            ? 'bg-[#c25a54] text-white'
                            : 'border border-white/[0.09] bg-transparent text-[#8c9ab0] hover:text-[#f3a29d]'
                        }`}
                        aria-label={`Mark ${p.first_name} absent`}
                        aria-pressed={state === 'absent'}
                      >Absent</button>
                    </div>
                  </div>
                )
              })}
            </div>

            {/* Sticky save bar */}
            <div className="sticky bottom-0 z-10 mt-1 flex items-center justify-between gap-3 rounded-b-[20px] border-t border-white/[0.06] bg-[#0f1a2b] px-4 py-3 sm:px-[26px]">
              <div className="text-[13px] text-[#8c9ab0]">
                {existingLoaded && Object.keys(attendance).length > 0 ? (
                  <>Loaded existing · edit and re-save</>
                ) : counts.unmarked === counts.total ? (
                  <>Tap Here or Absent for each player</>
                ) : (
                  <>{counts.present + counts.absent} of {counts.total} marked</>
                )}
              </div>
              <button
                onClick={handleSave}
                disabled={loading || (counts.present + counts.absent === 0)}
                className="h-[42px] shrink-0 rounded-[11px] bg-[#4ecde6] px-5 text-sm font-semibold text-[#04141a] transition-colors hover:bg-[#7dddf0] disabled:cursor-not-allowed disabled:opacity-40 sm:px-[22px]"
              >
                {loading ? 'Saving…' : 'Save attendance'}
              </button>
            </div>

            {/* Success toast */}
            {success && (
              <div className="rounded-b-[20px] border-t border-[#67c79a]/30 bg-[rgba(103,199,154,0.1)] px-4 py-2.5 text-center text-xs font-semibold text-[#7fd4ab]">
                {success}
              </div>
            )}
          </>
        )}

        {/* Bottom padding when there is no save bar */}
        {groupId && enrolledPlayers.length === 0 && todaysTrials.length > 0 && <div className="h-3" />}
      </section>
    </div>
  )
}
