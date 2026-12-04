'use client'

/**
 * Trials page, right-hand column (Dec 2026 premium look): "Needs you" and "Best class for joining".
 * Look only. Every number comes from the trials already loaded on the page, and the one-tap
 * Confirm calls the same function as the row's Confirm button.
 */

export interface NeedsYouTrial {
  id: string
  childName: string
  groupName: string | null
  preferredDate: string | null
  status: string
  converted: boolean
  joinLinkSentAt?: string | null
}

const firstName = (name: string) => name.trim().split(/\s+/)[0] || name
const shortDay = (iso: string | null) =>
  iso ? new Date(iso.slice(0, 10) + 'T00:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }) : null
const namesOf = (rows: NeedsYouTrial[]) => {
  const names = rows.slice(0, 2).map((t) => firstName(t.childName))
  const more = rows.length - names.length
  return more > 0 ? `${names.join(', ')} and ${more} more` : names.join(' and ')
}

const CARD = 'rounded-[18px] bg-[#0f1a2b] shadow-[0_18px_40px_rgba(0,0,0,0.32)] px-[22px] py-5'
const ITEM = 'flex flex-col gap-2 rounded-xl bg-[#142236] px-3.5 py-3'
const CTA = 'self-start text-left text-[13px] font-semibold text-[#4ecde6] transition-colors hover:text-[#8fe3f2] disabled:opacity-50'

export default function TrialNeedsYou({
  trials,
  loadingId,
  onConfirm,
  onShow,
}: {
  trials: NeedsYouTrial[]
  loadingId: string | null
  onConfirm: (id: string) => void
  onShow: (filter: string) => void
}) {
  const waiting = trials.filter((t) => t.status === 'pending' && !t.converted)
  const cameNotJoined = trials.filter((t) => t.status === 'attended' && !t.converted)
  const linkSent = cameNotJoined.filter((t) => t.joinLinkSentAt).length
  const noShow = trials.filter((t) => t.status === 'no_show' && !t.converted)
  const total = waiting.length + cameNotJoined.length + noShow.length

  // Best class: joined ÷ trials booked for each class. Until anyone has joined from a trial,
  // say so and rank by how many came along instead.
  const anyJoined = trials.some((t) => t.converted)
  const byClass = new Map<string, { booked: number; hit: number }>()
  for (const t of trials) {
    if (!t.groupName) continue
    const row = byClass.get(t.groupName) || { booked: 0, hit: 0 }
    row.booked += 1
    if (anyJoined ? t.converted : t.status === 'attended') row.hit += 1
    byClass.set(t.groupName, row)
  }
  const best = [...byClass.entries()]
    .map(([name, r]) => ({ name, ...r, pct: r.booked ? Math.round((r.hit / r.booked) * 100) : 0 }))
    .sort((a, b) => b.pct - a.pct || b.hit - a.hit || b.booked - a.booked)
    .slice(0, 3)

  return (
    <aside className="flex flex-col gap-4" data-testid="trial-side">
      <section className={`${CARD} flex flex-col gap-3.5 border border-[rgba(216,169,90,0.28)]`} data-testid="trial-needs-you">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-[17px] font-extrabold tracking-[-0.02em]">Needs you</h2>
          {total > 0 && (
            <span className="font-display rounded-full bg-[rgba(216,169,90,0.15)] px-2.5 py-[3px] text-[13px] font-extrabold tabular-nums text-[#e2bc7a]">{total}</span>
          )}
        </div>

        {total === 0 && <p className="text-[13px] text-[#a9b6ca]">Nothing needs you right now. New bookings show here.</p>}

        {cameNotJoined.length > 0 && (
          <div className={ITEM}>
            <span className="text-[13.5px] font-semibold">{cameNotJoined.length} came but {cameNotJoined.length === 1 ? 'hasn’t' : 'haven’t'} joined</span>
            <span className="text-[12.5px] text-[#a9b6ca]">
              {namesOf(cameNotJoined)} came along. The joining link opens sign-up filled in.
              {linkSent > 0 && ` ${linkSent === cameNotJoined.length ? (linkSent === 1 ? 'Their link has' : 'All their links have') : `${linkSent} of them have`} already been sent.`}
            </span>
            <button type="button" className={CTA} onClick={() => onShow('notjoined')}>Show them and send the links</button>
          </div>
        )}

        {waiting.length > 0 && (
          <div className={ITEM}>
            <span className="text-[13.5px] font-semibold">{waiting.length} {waiting.length === 1 ? 'trial' : 'trials'} to confirm</span>
            <span className="text-[12.5px] text-[#a9b6ca]">
              {waiting.length === 1
                ? `${waiting[0].childName}${waiting[0].groupName ? ` for ${waiting[0].groupName}` : ''}${shortDay(waiting[0].preferredDate) ? ` on ${shortDay(waiting[0].preferredDate)}` : ''}.`
                : `${namesOf(waiting)} are waiting to hear back.`}
            </span>
            {waiting.length === 1 ? (
              <button type="button" className={CTA} disabled={loadingId === waiting[0].id} onClick={() => onConfirm(waiting[0].id)}>
                Confirm {firstName(waiting[0].childName)}
              </button>
            ) : (
              <button type="button" className={CTA} onClick={() => onShow('pending')}>Show them</button>
            )}
          </div>
        )}

        {noShow.length > 0 && (
          <div className={ITEM}>
            <span className="text-[13.5px] font-semibold">{noShow.length} didn’t come</span>
            <span className="text-[12.5px] text-[#a9b6ca]">
              {noShow.length === 1
                ? `${noShow[0].childName} missed the trial${shortDay(noShow[0].preferredDate) ? ` on ${shortDay(noShow[0].preferredDate)}` : ''}.`
                : `${namesOf(noShow)} missed their trials.`}
            </span>
            <button type="button" className={CTA} onClick={() => onShow('no_show')}>
              {noShow.length === 1 ? `Move ${firstName(noShow[0].childName)}’s trial` : 'Show them'}
            </button>
          </div>
        )}
      </section>

      {best.length > 0 && (
        <section className={`${CARD} flex flex-col gap-3 border border-white/[0.06]`} data-testid="trial-best-class">
          <h2 className="font-display text-[17px] font-extrabold tracking-[-0.02em]">{anyJoined ? 'Best class for joining' : 'Best class for coming along'}</h2>
          {!anyJoined && <p className="-mt-1 text-[12.5px] text-[#8c9ab0]">No one has joined from a trial yet, so this shows who came along.</p>}
          {best.map((b, i) => (
            <div key={b.name} className="flex flex-col gap-1.5">
              <div className="flex items-baseline justify-between gap-3 text-[13px]">
                <span className="min-w-0 truncate text-[#c4cfdf]">{b.name}</span>
                <span className="font-display shrink-0 font-bold tabular-nums">{b.hit} of {b.booked} {anyJoined ? 'joined' : 'came'}</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-md bg-[#1b2b44]">
                <div className={`h-full rounded-md ${i === 0 && b.hit > 0 ? 'bg-[#7fd4ab]' : 'bg-[#4ecde6]'}`} style={{ width: `${b.pct}%` }} />
              </div>
            </div>
          ))}
        </section>
      )}
    </aside>
  )
}
