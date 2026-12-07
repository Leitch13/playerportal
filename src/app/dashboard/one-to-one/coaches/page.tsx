import { requireAdmin, getCoaches, getVenues, getHours, getClosures, getExceptions, DAY, hhmm, fmtDate } from '@/lib/one-to-one/db'
import { addDays, todayLondon } from '@/lib/one-to-one/time'
import { ActionButton, ActionForm, Field, VenueForm } from '../ui'
import { inputCls, cardCls, headingCls } from '../styles'

export const dynamic = 'force-dynamic'

// Coaches & venues — the academy sets the hours. They roll forward by definition.
// A coach can flag a day or add hours from their own My 1-2-1s page; the academy can do
// both here on their behalf, and is the only one who can block, remove or delete.
export default async function CoachesPage() {
  const { admin, orgId } = await requireAdmin()
  const today = todayLondon(), horizon = addDays(today, 90)
  const [coaches, venues, hours, closures, exceptions] = await Promise.all([
    getCoaches(admin, orgId), getVenues(admin, orgId), getHours(admin, orgId), getClosures(admin, orgId, today, horizon), getExceptions(admin, orgId, today, horizon),
  ])
  const vname = (id: string) => venues.find((v) => v.id === id)?.name || ''
  const liveHours = hours.filter((h) => !h.effective_to || h.effective_to >= today)
  const KEY = ['', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const
  const toMin = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + (m || 0) }
  // Free time is coach hours ∩ venue opening hours. Hours outside the venue's sell nothing, so flag them.
  const onSale = (h: { venue_id: string; weekday: number; start_minutes: number; end_minutes: number }) => {
    const v = venues.find((x) => x.id === h.venue_id); if (!v || !v.is_active) return false
    const open = ((v.weekly_hours as Record<string, [string, string][]> | null)?.[KEY[h.weekday]] ?? []) as [string, string][]
    return open.some(([a, b]) => h.start_minutes < toMin(b) && h.end_minutes > toMin(a))
  }

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <h2 className={`flex items-center gap-2 ${headingCls}`}>
          <svg className="h-[18px] w-[18px] text-[#4ecde6]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8} aria-hidden><path strokeLinecap="round" strokeLinejoin="round" d="M12 21s-7-6.2-7-11.5a7 7 0 0114 0C19 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></svg>
          Venues
        </h2>
        {venues.map((v) => (
          <div key={v.id} className={`${cardCls} p-5`}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="font-display text-[16px] font-bold text-white">{v.name} {!v.is_active && <span className="ml-1 rounded-full bg-white/[0.06] px-2 py-0.5 font-sans text-[11px] font-semibold text-[#a9b6ca]">not in use</span>}</div>
                <div className="text-[12.5px] text-[#a9b6ca]">{v.address || ''}</div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const).map((k) => {
                    const r = v.weekly_hours?.[k]?.[0]
                    return <span key={k} className={`rounded-lg border px-2 py-0.5 text-[11.5px] tabular-nums ${r ? 'border-[#293b58] bg-white/[0.04] text-white/90' : 'border-white/[0.06] text-white/40'}`}>{k[0].toUpperCase() + k.slice(1)} {r ? `${r[0]}–${r[1]}` : 'closed'}</span>
                  })}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <VenueForm venue={v} />
                <ActionButton tone="danger" confirm={`Delete ${v.name}? Its opening hours and any coach hours there go with it. This can't be undone.`} body={{ action: 'venue.remove', id: v.id }}>Delete</ActionButton>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {closures.filter((c) => c.venue_id === v.id).map((c) => (
                <span key={c.id} className="inline-flex items-center gap-1 rounded-md border border-red-400/35 bg-red-400/10 px-2 py-0.5 text-[11px] text-red-200">
                  Closed {fmtDate(c.closed_on)}{c.reason ? ` · ${c.reason}` : ''}
                  <ActionButton tone="quiet" className="!px-1 !py-0 !text-[11px]" body={{ action: 'venue.closure.remove', id: c.id }}><svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.4} aria-label="Remove"><path strokeLinecap="round" d="M6 6l12 12M18 6L6 18" /></svg></ActionButton>
                </span>
              ))}
              <ActionForm action="venue.closure.add" extra={{ venueId: v.id }} submitLabel="Close a date" className="!space-y-0 flex flex-wrap items-end gap-2">
                <input name="date" type="date" className={inputCls + ' !w-auto !py-1 !text-[11px]'} />
                <input name="reason" placeholder="reason" className={inputCls + ' !w-32 !py-1 !text-[11px]'} />
              </ActionForm>
            </div>
          </div>
        ))}
        <VenueForm />
      </section>

      <section className="space-y-3">
        <h2 className={`flex items-center gap-2 ${headingCls}`}>
          <svg className="h-[18px] w-[18px] text-[#4ecde6]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8} aria-hidden><circle cx="12" cy="8" r="3.5" /><path strokeLinecap="round" d="M5 20a7 7 0 0114 0" /></svg>
          Coaches and their hours
        </h2>
        <p className="-mt-1 text-[12.5px] text-[#a9b6ca]">Times are 24-hour (16:30), or type 4:30pm. A coach's hours only go on sale while the venue is open, so set the venue's opening hours first.</p>
        {coaches.length === 0 && <p className="text-xs text-[#a9b6ca]">No coach logins in this academy yet. Add staff under Settings first.</p>}
        {coaches.map((c) => {
          const mine = liveHours.filter((h) => h.coach_id === c.id)
          const myEx = exceptions.filter((e) => e.coach_id === c.id)
          return (
            <div key={c.id} className={`${cardCls} p-5`}>
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#4ecde6]/30 bg-[#4ecde6]/15 font-display text-sm font-bold uppercase text-[#4ecde6]" aria-hidden>{(c.full_name || c.email || '?').trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('')}</span>
                <div className="min-w-0 truncate font-display text-[16px] font-bold text-white">{c.full_name || c.email}</div>
              </div>
              <dl className="mt-3 grid grid-cols-[44px_1fr] gap-x-3 gap-y-1.5 text-xs">
                {[1, 2, 3, 4, 5, 6, 7].map((d) => (
                  <div key={d} className="contents">
                    <dt className="pt-0.5 font-semibold text-[#a9b6ca]">{DAY[d]}</dt>
                    <dd className="flex flex-wrap gap-1.5">
                      {mine.filter((h) => h.weekday === d).map((h) => (
                        <span key={h.id} className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 ${onSale(h) ? 'border-[#293b58] bg-white/[0.04] text-white/85' : 'border-[#e0736d]/45 bg-[#e0736d]/10 text-[#fbd9d6]'}`} title={onSale(h) ? undefined : 'Outside this venue\'s opening hours, so nothing here is on sale'}>
                          {hhmm(h.start_minutes)}–{hhmm(h.end_minutes)} · {vname(h.venue_id)}{onSale(h) ? '' : ' · not on sale, venue closed then'}
                          <ActionButton tone="quiet" className="!px-1 !py-0 !text-[11px]" confirm="Remove these hours? Sessions already booked stay as they are." body={{ action: 'hours.remove', id: h.id }}>Remove</ActionButton>
                        </span>
                      ))}
                      {mine.filter((h) => h.weekday === d).length === 0 && <span className="text-[#8c9ab0]">off</span>}
                    </dd>
                  </div>
                ))}
              </dl>
              {venues.length > 0 && (
                <ActionForm action="hours.add" extra={{ coachId: c.id }} submitLabel="Add hours" className="mt-3">
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                    <Field label="Day"><select name="weekday" className={inputCls}>{[1, 2, 3, 4, 5, 6, 7].map((d) => <option key={d} value={d}>{DAY[d]}</option>)}</select></Field>
                    <Field label="Venue"><select name="venueId" className={inputCls}>{venues.filter((v) => v.is_active).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></Field>
                    <Field label="From"><input name="start" placeholder="16:00" required className={inputCls} /></Field>
                    <Field label="To"><input name="end" placeholder="19:30" required className={inputCls} /></Field>
                    <Field label="Starting"><input name="from" type="date" defaultValue={today} className={inputCls} /></Field>
                  </div>
                </ActionForm>
              )}
              {myEx.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {myEx.map((e) => (
                    <span key={e.id} className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] ${e.kind === 'flag' && e.status === 'open' ? 'border-red-400/40 bg-red-400/10 text-red-200' : e.kind === 'extra' ? 'border-emerald-400/35 bg-emerald-400/[0.07] text-emerald-200' : 'border-[#293b58] text-white/60'}`}>
                      {e.kind === 'flag' ? 'Flagged' : e.kind === 'extra' ? 'Extra' : 'Blocked'} {fmtDate(e.exception_date)}{e.start_minutes != null ? ` ${hhmm(e.start_minutes)}–${hhmm(e.end_minutes!)}` : ''}{e.status === 'resolved' && e.kind === 'flag' ? ' · sorted' : ''}
                      <ActionButton tone="quiet" className="!px-1 !py-0 !text-[11px]" body={{ action: 'exception.remove', id: e.id }}><svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.4} aria-label="Remove"><path strokeLinecap="round" d="M6 6l12 12M18 6L6 18" /></svg></ActionButton>
                    </span>
                  ))}
                </div>
              )}
              <div className="mt-3 grid gap-3 md:grid-cols-2">
                <ActionForm action="exception.add" extra={{ coachId: c.id, kind: 'extra' }} submitLabel="Add extra hours" className="!space-y-1.5">
                  <span className="text-[11px] text-[#a9b6ca]">One-off extra hours, on sale straight away</span>
                  <div className="grid grid-cols-2 gap-1 sm:grid-cols-4">
                    <input name="date" type="date" className={inputCls + ' !py-1 !text-[11px]'} />
                    <select name="venueId" className={inputCls + ' !py-1 !text-[11px]'}>{venues.filter((v) => v.is_active).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select>
                    <input name="start" placeholder="10:00" className={inputCls + ' !py-1 !text-[11px]'} />
                    <input name="end" placeholder="12:00" className={inputCls + ' !py-1 !text-[11px]'} />
                  </div>
                </ActionForm>
                <ActionForm action="exception.add" extra={{ coachId: c.id, kind: 'flag' }} submitLabel="Flag a day" className="!space-y-1.5">
                  <span className="text-[11px] text-[#a9b6ca]">Can&apos;t make it · lands on Needs attention as a cover problem</span>
                  <div className="grid grid-cols-2 gap-1 sm:grid-cols-4">
                    <input name="date" type="date" className={inputCls + ' !py-1 !text-[11px]'} />
                    <input name="start" placeholder="all day" className={inputCls + ' !py-1 !text-[11px]'} />
                    <input name="end" placeholder="" className={inputCls + ' !py-1 !text-[11px]'} />
                    <input name="note" placeholder="reason" className={inputCls + ' !py-1 !text-[11px]'} />
                  </div>
                </ActionForm>
              </div>
            </div>
          )
        })}
      </section>
    </div>
  )
}
