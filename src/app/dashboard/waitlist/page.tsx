import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { requireFeature } from '@/lib/features'
import WaitlistManager from './WaitlistManager'

// WAITLIST_SCHEMA_FIX_ENABLED — see /api/waitlist/accept/route.ts.
const SCHEMA_FIX_ON = process.env.WAITLIST_SCHEMA_FIX_ENABLED === 'true'
const ENTRIES_SELECT = SCHEMA_FIX_ON
  ? `id, position, status, created_at, offered_at, expires_at,
     player:players(id, first_name, last_name),
     parent:profiles!waitlist_parent_id_fkey(full_name, email),
     group:training_groups!waitlist_group_id_fkey(id, name)`
  : `id, position, status, created_at, offered_at, expires_at,
     player:players(id, first_name, last_name),
     parent:profiles!waitlist_parent_id_fkey(full_name, email),
     group:training_groups!waitlist_training_group_id_fkey(id, name)`

export default async function WaitlistPage() {
  const supabase = await createClient()
  const { data: role } = await supabase.rpc('get_my_role')
  if (!role || !['admin', 'coach'].includes(role)) redirect('/dashboard')
  await requireFeature('waitlists')

  const { data: orgId } = await supabase.rpc('get_my_org')

  const { data: entries } = await supabase
    .from('waitlist')
    .select(ENTRIES_SELECT)
    .eq('organisation_id', orgId)
    .in('status', ['waiting', 'offered', 'accepted', 'declined', 'expired'])
    .order('position')

  // Group by class
  const grouped = new Map<string, { groupName: string; groupId: string; entries: typeof entries }>()
  for (const entry of entries || []) {
    const g = entry.group as unknown as { id: string; name: string } | null
    if (!g) continue
    if (!grouped.has(g.id)) {
      grouped.set(g.id, { groupName: g.name, groupId: g.id, entries: [] })
    }
    grouped.get(g.id)!.entries!.push(entry)
  }

  // Count active (waiting + offered) per group for the subtitle
  const activeCount = (items: typeof entries) =>
    (items || []).filter((e) => e.status === 'waiting' || e.status === 'offered').length

  // Dec 2026 premium look — the summary strip, counted from the entries above.
  const all = entries || []
  const waitingCount = all.filter((e) => e.status === 'waiting').length
  const offeredCount = all.filter((e) => e.status === 'offered').length
  const acceptedCount = all.filter((e) => e.status === 'accepted').length
  const classesWithQueue = Array.from(grouped.values()).filter((g) => activeCount(g.entries) > 0).length
  const statCard = 'flex min-w-0 flex-col gap-2.5 rounded-[18px] border border-white/[0.06] bg-[#0f1a2b] px-5 py-[18px] shadow-[0_18px_40px_rgba(0,0,0,0.32)]'
  const statLabel = 'text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8c9ab0]'
  const statValue = 'font-display text-[30px] font-extrabold leading-none tracking-[-0.02em] tabular-nums'

  return (
    <div className="bg-[#080e18] -m-6 lg:-m-8 p-4 sm:p-6 lg:p-8 min-h-screen text-white space-y-[22px]">
      <div>
        <h1 className="font-display text-[28px] font-extrabold tracking-[-0.02em] text-white sm:text-[32px]">Waitlist</h1>
        <p className="mt-1 max-w-3xl text-sm text-[#a9b6ca]">Manage players waiting for spots in full classes. When a spot opens, the next person is automatically offered the place.</p>
      </div>

      {grouped.size > 0 && (
        <section aria-label="Your waiting list at a glance" className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4" data-testid="waitlist-summary">
          <div className={statCard}>
            <p className={statLabel}>Waiting</p>
            <p className={`${statValue} text-white`}>{waitingCount}</p>
            <p className="text-[12.5px] text-[#8c9ab0]">{waitingCount === 1 ? 'child in the queue' : 'children in the queue'}</p>
          </div>
          <div className={statCard}>
            <p className={statLabel}>Offered a place</p>
            <p className={`${statValue} ${offeredCount > 0 ? 'text-[#4ecde6]' : 'text-white'}`}>{offeredCount}</p>
            <p className="text-[12.5px] text-[#8c9ab0]">{offeredCount > 0 ? 'waiting for the family to reply' : 'No offers out right now'}</p>
          </div>
          <div className={statCard}>
            <p className={statLabel}>Took the place</p>
            <p className={`${statValue} ${acceptedCount > 0 ? 'text-[#7fd4ab]' : 'text-white'}`}>{acceptedCount}</p>
            <p className="text-[12.5px] text-[#8c9ab0]">accepted an offer</p>
          </div>
          <div className={statCard}>
            <p className={statLabel}>Classes with a queue</p>
            <p className={`${statValue} text-white`}>{classesWithQueue}</p>
            <p className="text-[12.5px] text-[#8c9ab0]">of {grouped.size} with a waiting list</p>
          </div>
        </section>
      )}

      {/* Auto-promote info banner */}
      <div className="flex items-start gap-3 rounded-[18px] border border-[#4ecde6]/20 bg-[#4ecde6]/[0.05] p-4 sm:items-center">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#4ecde6]/30 bg-[#4ecde6]/10 text-[#4ecde6]">
          <svg className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth={1.9} viewBox="0 0 24 24" aria-hidden>
            <path strokeLinecap="round" strokeLinejoin="round" d="M13 2L4.5 13.5H12L11 22l8.5-11.5H12L13 2z" />
          </svg>
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-white">Auto-promote is active</p>
          <p className="mt-0.5 text-[12.5px] leading-relaxed text-[#a9b6ca]">When an enrolment is cancelled, the next person on the waitlist is automatically offered the spot with a 48-hour deadline. Expired offers cascade to the next person.</p>
        </div>
      </div>

      {grouped.size === 0 && (
        <div className="rounded-[18px] border border-white/[0.06] bg-[#0f1a2b] p-12 text-center shadow-[0_18px_40px_rgba(0,0,0,0.32)]">
          <span className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-white/[0.07] bg-white/[0.04] text-[#4ecde6]">
            <svg className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={1.7} viewBox="0 0 24 24" aria-hidden>
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </span>
          <p className="font-display text-lg font-bold">No one on the waitlist</p>
          <p className="mt-1 text-sm text-[#a9b6ca]">All classes have available spots</p>
        </div>
      )}

      {Array.from(grouped.values()).map((group) => (
        <section key={group.groupId} className="overflow-hidden rounded-[18px] border border-white/[0.06] bg-[#0f1a2b] shadow-[0_18px_40px_rgba(0,0,0,0.32)]">
          <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] px-5 py-4 sm:px-6">
            <div className="min-w-0">
              <h2 className="truncate font-display text-[17px] font-bold text-white">{group.groupName}</h2>
              <p className="mt-0.5 text-[12.5px] text-[#8c9ab0]">{activeCount(group.entries)} active &middot; {group.entries!.length} total</p>
            </div>
          </div>
          <WaitlistManager entries={(group.entries || []).map(e => {
            const player = e.player as unknown as { id: string; full_name?: string; first_name?: string; last_name?: string } | null
            const parent = e.parent as unknown as { full_name: string; email: string } | null
            return {
              id: e.id,
              position: e.position,
              status: e.status,
              created_at: e.created_at,
              offered_at: e.offered_at,
              expires_at: e.expires_at,
              playerName: player?.full_name || `${player?.first_name || ''} ${player?.last_name || ''}`.trim() || 'Unknown',
              parentName: parent?.full_name || 'Unknown',
              parentEmail: parent?.email || '',
            }
          })} groupId={group.groupId} />
        </section>
      ))}
    </div>
  )
}
