/**
 * §2 My Children — per-child summary so the parent instantly understands
 * "who is enrolled and where".
 *
 * For each child:
 *   • name + (age if DOB present)
 *   • count of active enrolments
 *   • sessions-per-week (sum across active enrolments' plans)
 *   • per-row actions: View Profile / View Reports (existing routes)
 *
 * Pure server component.
 */
import Link from 'next/link'

export interface ChildSummary {
  id: string
  first_name: string
  last_name: string
  date_of_birth: string | null
  activeClassCount: number
  sessionsPerWeek: number      // sum across active enrolments
}

function computeAge(dob: string | null): number | null {
  if (!dob) return null
  const d = new Date(dob)
  if (Number.isNaN(d.getTime())) return null
  const now = new Date()
  let age = now.getFullYear() - d.getFullYear()
  const m = now.getMonth() - d.getMonth()
  if (m < 0 || (m === 0 && now.getDate() < d.getDate())) age--
  return age
}

export default function MyChildrenList({ children }: { children: ChildSummary[] }) {
  if (children.length === 0) {
    return (
      <section className="relative overflow-hidden rounded-3xl border border-[#243652] bg-gradient-to-b from-[#132238] to-[#0d1726] shadow-[0_18px_40px_-24px_rgba(0,0,0,0.9)] p-6 text-center" data-testid="my-children-empty">
        <h2 className="text-[10px] font-semibold uppercase tracking-[0.12em] text-white/40 mb-2">My children</h2>
        <p className="text-sm text-white/70 mb-4">No children added yet.</p>
        <Link
          href="/dashboard/children"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold bg-[#4ecde6] text-[#04141a] hover:opacity-90 transition-opacity"
        >
          Add your first child →
        </Link>
      </section>
    )
  }

  return (
    <section className="space-y-3" data-testid="my-children-list">
      <div className="flex items-baseline justify-between">
        <h2 className="text-[10px] font-semibold uppercase tracking-[0.12em] text-white/40">My children</h2>
        <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-white/40">{children.length} {children.length === 1 ? 'child' : 'children'}</span>
      </div>
      <div className="relative overflow-hidden rounded-3xl border border-[#243652] bg-gradient-to-b from-[#132238] to-[#0d1726] shadow-[0_18px_40px_-24px_rgba(0,0,0,0.9)] divide-y divide-white/[0.06]">
        {children.map(c => {
          const age = computeAge(c.date_of_birth)
          return (
            <div key={c.id} className="p-4 flex items-center justify-between gap-3 flex-wrap" data-testid="my-children-row">
              <div aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#0b1524] text-sm font-bold text-[#4ecde6] ring-2 ring-[#4ecde6]/40">{(c.first_name || '?')[0]}</div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-0.5">
                  <h3 className="text-base font-semibold text-white truncate">
                    {c.first_name} {c.last_name}
                  </h3>
                  {age != null && (
                    <span className="shrink-0 rounded-full border border-[#1d2c42] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#93a2ba]">
                      Age {age}
                    </span>
                  )}
                </div>
                <p className="text-xs text-white/55">
                  {c.activeClassCount > 0 ? (
                    <>
                      <strong className="text-white/75">{c.activeClassCount}</strong> {c.activeClassCount === 1 ? 'class' : 'classes'}
                      {c.sessionsPerWeek > 0 && <> · {c.sessionsPerWeek} sess/week</>}
                    </>
                  ) : (
                    <span className="italic text-white/40">No active classes</span>
                  )}
                </p>
              </div>
              <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:shrink-0">
                <Link
                  href={`/dashboard/players/${c.id}`}
                  className="text-center rounded-xl border border-[#243652] px-3 py-2 text-xs font-semibold text-white/80 transition-colors hover:border-white/30 hover:text-white"
                >
                  View profile
                </Link>
                <Link
                  href={`/dashboard/players/${c.id}/report`}
                  className="text-center rounded-xl border border-[#4ecde6]/30 px-3 py-2 text-xs font-semibold text-[#4ecde6] transition-colors hover:border-[#4ecde6]/60"
                >
                  Reports →
                </Link>
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}
