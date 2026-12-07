import Link from 'next/link'
import { requireAdmin, needsAttention, getCoaches, getVenues, getSlots, getSessions, hhmm, fmtDate, type AttentionItem } from '@/lib/one-to-one/db'
import { addDays, todayLondon } from '@/lib/one-to-one/time'
import { ActionButton } from './ui'
import { NeedsGroup } from './NeedsGroup'
import { cardCls, statCardCls, statLabelCls, statNumCls, statNoteCls, headingCls, secondaryBtnCls } from './styles'
import WhatsAppItButton from '@/components/WhatsAppItButton'
import { emailsNotReaching, reachLine } from '@/lib/email-not-reaching'

export const dynamic = 'force-dynamic'

// Needs attention — the home screen. If it would need a human, it's here.
// Everything else is silent.

// Most urgent first: a session with no coach, then money, then housekeeping.
const KIND_ORDER: AttentionItem['kind'][] = ['cover', 'closure', 'charge', 'unpaid', 'pair', 'request', 'hold']
const GROUP_LABEL: Record<AttentionItem['kind'], string> = {
  cover: 'A coach is out', closure: 'A venue is closed', charge: 'Card payments failed', unpaid: 'Set up, not paid yet',
  pair: '2-to-1 with a seat free', request: 'Parents asking for a time', hold: 'Held while someone pays',
}
// One plain line under each group, so the rows don't have to repeat it.
const GROUP_SUB: Record<AttentionItem['kind'], string> = {
  cover: 'These sessions need another coach.', closure: 'Move these sessions to another day or venue.', charge: 'Send a pay link, or mark it paid in cash.',
  unpaid: '', pair: 'Pair them so both seats are filled.', request: "Offer them a time, then mark it done.", hold: 'Waiting for a parent to finish paying.',
}
const LINK_BTN = secondaryBtnCls

export default async function NeedsAttentionPage() {
  const { admin, orgId } = await requireAdmin()
  const today = todayLondon()
  const [items, coaches, venues, slots, week] = await Promise.all([
    needsAttention(admin, orgId), getCoaches(admin, orgId), getVenues(admin, orgId), getSlots(admin, orgId), getSessions(admin, orgId, today, addDays(today, 6)),
  ])
  const active = slots.filter((s) => s.status === 'active')
  const paused = slots.filter((s) => s.status === 'paused').length
  const thisWeek = week.filter((s) => s.status === 'scheduled')
  const adhoc = thisWeek.filter((s) => s.source === 'adhoc').length
  // Families whose emails aren't arriving (bounced / blocked): the pay link has to go by WhatsApp (src/lib/email-not-reaching.ts).
  const notReaching = await emailsNotReaching(admin, items.filter((i) => i.kind === 'charge').map((i) => i.ids.email as string | null)).catch(() => new Map())
  const cover = items.filter((i) => i.kind === 'cover' || i.kind === 'closure').length
  const unpaid = items.filter((i) => i.kind === 'charge').length
  // A regular whose parent hasn't paid the set-up link has paid nothing yet, so the
  // tile must not say "everyone is paid up" while those are open.
  const notSetUp = items.filter((i) => i.kind === 'unpaid').length
  const owing = unpaid + notSetUp
  const owingSub = unpaid && notSetUp ? `${unpaid} card failed · ${notSetUp} not set up yet`
    : unpaid ? 'the card failed, your call'
    : notSetUp ? `${notSetUp === 1 ? "hasn't" : "haven't"} paid the set-up link`
    : 'everyone is paid up'
  const empty = active.length === 0 && items.length === 0
  const cname = (id: string) => coaches.find((c) => c.id === id)?.full_name?.split(' ')[0] || 'Coach'
  const vname = (id: string) => venues.find((v) => v.id === id)?.name || ''
  const byDay = [...thisWeek.reduce((m, s) => m.set(s.session_date, [...(m.get(s.session_date) || []), s]), new Map<string, typeof thisWeek>()).entries()]

  return (
    <div className="space-y-6">
      <section aria-label="Your 1-2-1s at a glance" className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4" data-testid="one-to-one-summary">
        <Stat n={active.length} label="Regulars" sub={paused ? `${paused} paused` : 'all rolling on'} href="/dashboard/one-to-one/regulars" />
        <Stat n={thisWeek.length} label="Sessions this week" sub={adhoc ? `${adhoc} booked as one-offs` : 'none booked as one-offs yet'} href="/dashboard/one-to-one/timetable" />
        <Stat n={cover} label="Cover needed" sub={cover ? 'a coach or a venue is out' : 'every session has its coach'} tone={cover ? 'danger' : 'ok'} />
        <Stat n={owing} label={unpaid || !notSetUp ? 'Unpaid months' : 'Not paid yet'} sub={owingSub} tone={unpaid ? 'danger' : owing ? 'warn' : 'ok'} href={owing ? '/dashboard/one-to-one/regulars' : undefined} />
      </section>

      {empty ? (
        <div className={`${cardCls} p-6 text-center sm:p-8`}>
          <h2 className="font-display text-xl font-extrabold tracking-[-0.01em] text-white">Three steps and it runs itself</h2>
          <ol className="mx-auto mt-5 grid max-w-3xl gap-3 text-left text-sm text-[#c4cfdf] sm:grid-cols-3">
            <li className="rounded-2xl border border-white/[0.06] bg-[#0f1a2b] p-4"><span className="mb-2 flex h-8 w-8 items-center justify-center rounded-lg border border-[#4ecde6]/30 bg-[#4ecde6]/15 font-display text-sm font-bold text-[#4ecde6]">1</span><b className="block text-white">Venues</b>Where you coach and when each place is open.</li>
            <li className="rounded-2xl border border-white/[0.06] bg-[#0f1a2b] p-4"><span className="mb-2 flex h-8 w-8 items-center justify-center rounded-lg border border-[#4ecde6]/30 bg-[#4ecde6]/15 font-display text-sm font-bold text-[#4ecde6]">2</span><b className="block text-white">Coaches&apos; hours</b>Who coaches where, on which nights. Free time goes on sale at once.</li>
            <li className="rounded-2xl border border-white/[0.06] bg-[#0f1a2b] p-4"><span className="mb-2 flex h-8 w-8 items-center justify-center rounded-lg border border-[#4ecde6]/30 bg-[#4ecde6]/15 font-display text-sm font-bold text-[#4ecde6]">3</span><b className="block text-white">Regulars</b>Give each keeper their slot. They get a link to pay and save a card.</li>
          </ol>
          <Link href="/dashboard/one-to-one/coaches" className="mt-6 inline-flex h-10 items-center rounded-[10px] bg-[#4ecde6] px-5 text-sm font-semibold text-[#04141a] transition-colors hover:bg-[#8fe3f2]">Start with venues</Link>
        </div>
      ) : (
        <section className={`overflow-hidden ${cardCls}`}>
          <header className="flex items-center justify-between gap-3 border-b border-white/[0.06] px-5 py-4">
            <h2 className={`flex items-center gap-2 ${headingCls}`}>
              <svg className="h-[18px] w-[18px] text-[#4ecde6]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8} aria-hidden><path strokeLinecap="round" strokeLinejoin="round" d="M15 17h5l-1.4-1.4A2 2 0 0118 14.2V11a6 6 0 10-12 0v3.2a2 2 0 01-.6 1.4L4 17h5m6 0a3 3 0 11-6 0m6 0H9" /></svg>
              Needs you
            </h2>
            <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${items.length ? 'bg-[#e0736d]/15 text-[#f3a7a2]' : 'bg-[#67c79a]/15 text-[#8fdcb6]'}`}>{items.length ? `${items.length} to do` : 'all clear'}</span>
          </header>
          {items.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-[#a9b6ca]">Nothing needs you. Regulars roll on, free time is on sale.</p>
          ) : (
            <div data-testid="needs-you-groups">
              {KIND_ORDER.filter((kind) => items.some((i) => i.kind === kind)).map((kind) => {
                const list = items.filter((i) => i.kind === kind)
                const n = list.length
                if (kind === 'unpaid') {
                  // One link per family covers all their slots, so count families, not slots.
                  const fams = new Set(list.map((i) => String(i.ids.parentId))).size
                  return (
                    <NeedsGroup
                      key={kind}
                      testId="needs-unpaid"
                      title={`${fams} ${fams === 1 ? "family hasn't" : "families haven't"} paid to start`}
                      sub="Their time is held until they pay the set-up link, or you mark them paid in cash."
                      actions={fams > 1 ? (
                        <ActionButton tone="primary" result="sent" confirm={`Email all ${fams} families their set-up link again? Each link shows everything they owe up to the end of this month.`} body={{ action: 'slot.setup_link_all' }}>{`Resend all ${fams} links`}</ActionButton>
                      ) : undefined}
                      rows={list.map((it) => (
                        <div key={it.key} className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between" data-testid="needs-unpaid-row">
                          <div className="min-w-0 text-sm">
                            <span className="font-semibold text-white">{it.ids.child as string}</span>
                            <span className="text-[#a9b6ca]"> · {it.ids.when as string} · {it.ids.coach as string}{it.ids.price ? ` · £${(Number(it.ids.price) / 100).toFixed(2).replace(/\.00$/, '')} a session` : ''}</span>
                          </div>
                          <div className="flex shrink-0 flex-wrap items-center gap-2">
                            <ActionButton body={{ action: 'slot.setup_link', id: it.ids.slotId }}>Resend link</ActionButton>
                            <WhatsAppItButton kind="setup" id={it.ids.slotId as string} compact />
                            <ActionButton confirm="Mark everything this family owes up to the end of this month as paid in cash or by bank transfer? Their sessions go live, the next month starts clean, and it records your name and the time." body={{ action: 'slot.cash_setup', id: it.ids.slotId }}>Paid in cash or bank transfer</ActionButton>
                            <details className="relative">
                              <summary aria-label="More" className="flex h-8 w-8 cursor-pointer list-none items-center justify-center rounded-lg border border-[#293b58] text-white/70 hover:text-white lg:h-10 lg:w-10 [&::-webkit-details-marker]:hidden"><svg className="h-4 w-4" fill="currentColor" viewBox="0 0 24 24" aria-hidden><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg></summary>
                              <div className="absolute right-0 z-10 mt-1.5 rounded-xl border border-[#293b58] bg-[#132238] p-1.5 shadow-xl">
                                <ActionButton tone="danger" confirm="Release this slot? The time goes back on sale." body={{ action: 'slot.status', id: it.ids.slotId, status: 'released' }}>Release the slot</ActionButton>
                              </div>
                            </details>
                          </div>
                        </div>
                      ))}
                    />
                  )
                }
                return (
                  <NeedsGroup
                    key={kind}
                    title={n > 1 ? `${GROUP_LABEL[kind]} · ${n}` : GROUP_LABEL[kind]}
                    sub={GROUP_SUB[kind]}
                    rows={list.map((it) => (
                      <div key={it.key} className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between lg:gap-5">
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-white">{it.title}</div>
                          <p className="mt-0.5 max-w-3xl text-xs leading-relaxed text-[#a9b6ca]">{it.detail}</p>
                          {it.kind === 'charge' && notReaching.get(String(it.ids.email || '').trim().toLowerCase()) && (
                            <p className="mt-1 text-xs font-semibold text-red-300" data-testid="email-not-reaching">{reachLine(notReaching.get(String(it.ids.email || '').trim().toLowerCase())!)} Use WhatsApp it.</p>
                          )}
                        </div>
                        <div className="flex shrink-0 flex-wrap gap-2 lg:justify-end">
                          {it.kind === 'cover' && (
                            <>
                              {(it.ids.sessionIds as string[]).length > 0 && coaches.filter((c) => c.id !== it.ids.coachId).slice(0, 3).map((c) => (
                                <ActionButton key={c.id} tone="primary" body={{ action: 'session.cover', coachId: c.id, sessionIds: it.ids.sessionIds, exceptionId: it.ids.exceptionId }}>
                                  {c.full_name || 'Coach'} covers
                                </ActionButton>
                              ))}
                              <Link href={`/dashboard/one-to-one/timetable?from=${it.date}`} className={LINK_BTN}>Open the day</Link>
                              <ActionButton tone="quiet" body={{ action: 'exception.resolve', id: it.ids.exceptionId }}>Mark sorted</ActionButton>
                            </>
                          )}
                          {it.kind === 'closure' && (
                            <Link href={`/dashboard/one-to-one/timetable?from=${it.date}`} className={LINK_BTN}>Move the sessions</Link>
                          )}
                          {it.kind === 'request' && (
                            <>
                              <ActionButton tone="primary" body={{ action: 'request.status', id: it.ids.requestId, status: 'offered' }}>I&apos;ve offered a time</ActionButton>
                              <ActionButton tone="quiet" body={{ action: 'request.status', id: it.ids.requestId, status: 'closed' }}>Close</ActionButton>
                            </>
                          )}
                          {it.kind === 'pair' && (
                            <Link href="/dashboard/one-to-one/regulars" className={LINK_BTN}>Pair them</Link>
                          )}
                          {it.kind === 'charge' && (
                            <>
                              <ActionButton tone="primary" body={{ action: 'charge.remind', id: it.ids.chargeId }}>Send pay link</ActionButton>
                              <WhatsAppItButton kind="charge" id={it.ids.chargeId as string} compact />
                              <ActionButton body={{ action: 'charge.cash', id: it.ids.chargeId }} confirm="Mark this month as paid in cash? It records your name and the time.">Paid in cash</ActionButton>
                              {(it.ids.slotIds as string[]).map((sid, i) => (
                                <ActionButton key={sid} tone="danger" confirm="Release this slot? Future sessions come off and the time goes on sale." body={{ action: 'slot.status', id: sid, status: 'released' }}>Release {(it.ids.slotLabels as string[] | undefined)?.[i] || 'slot'}</ActionButton>
                              ))}
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                  />
                )
              })}
            </div>
          )}
        </section>
      )}

      {byDay.length > 0 && (
        <section className={`overflow-hidden ${cardCls}`}>
          <header className="flex items-center justify-between gap-3 border-b border-white/[0.06] px-5 py-4">
            <h2 className={`flex items-center gap-2 ${headingCls}`}>
              <svg className="h-[18px] w-[18px] text-[#4ecde6]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8} aria-hidden><rect x="3.5" y="5" width="17" height="15" rx="2.5" /><path strokeLinecap="round" d="M3.5 10h17M8 3v4M16 3v4" /></svg>
              The next seven days
            </h2>
            <Link href="/dashboard/one-to-one/timetable" className="shrink-0 text-[13px] font-semibold text-[#4ecde6] hover:text-[#8fe3f2]">Open the timetable</Link>
          </header>
          <div className="divide-y divide-white/[0.06]">
            {byDay.map(([date, list]) => (
              <div key={date} className="grid gap-x-5 gap-y-1.5 px-5 py-3.5 sm:grid-cols-[7.5rem_1fr]">
                <div className={`pt-1 text-[11px] font-semibold uppercase tracking-[0.08em] ${date === today ? 'text-[#4ecde6]' : 'text-[#a9b6ca]'}`}>{date === today ? 'Today' : fmtDate(date)}</div>
                <ul className="grid gap-1.5">
                  {list.map((s) => (
                    <li key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm">
                      <span className="w-11 font-semibold tabular-nums text-white">{hhmm(s.start_minutes)}</span>
                      <span className="min-w-0 text-white">{s.player ? `${s.player.first_name} ${s.player.last_name}` : s.guest_child_name || s.guest_name || 'One-off'}</span>
                      <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${s.source === 'adhoc' ? 'bg-[#d8a95a]/15 text-[#ecc98a]' : 'bg-[#4ecde6]/12 text-[#4ecde6]'}`}>{s.source === 'adhoc' ? 'one-off' : s.session_type === 'two_to_one' ? '2-to-1' : 'regular'}</span>
                      <span className="text-xs text-[#8c9ab0] sm:ml-auto">{cname(s.coach_id)} · {vname(s.venue_id)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}

function Stat({ n, label, sub, tone, href }: { n: number; label: string; sub: string; tone?: 'danger' | 'warn' | 'ok'; href?: string }) {
  const body = (
    <div className={`${statCardCls} ${tone === 'danger' ? '!border-[#e0736d]/40 !from-[#2a1a22] !to-[#1a1219]' : ''} ${href ? 'hover:border-[#4ecde6]/30' : ''}`}>
      <p className={statLabelCls}>{label}</p>
      <div className="flex items-baseline gap-2">
        <span className={`${statNumCls} ${tone === 'danger' ? 'text-[#f3a7a2]' : tone === 'warn' ? 'text-[#e2bc7a]' : 'text-white'}`}>{n}</span>
        {tone === 'ok' && (
          <svg className="h-4 w-4 text-[#7fd4ab]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.4} aria-label="All good"><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
        )}
      </div>
      <p className={statNoteCls}>{sub}</p>
    </div>
  )
  return href ? <Link href={href} className="block h-full">{body}</Link> : body
}
