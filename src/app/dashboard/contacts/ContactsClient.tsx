'use client'

import { useMemo, useState } from 'react'
import { PlusIcon, SearchIcon, UsersIcon } from '../_premium/icons'
import {
  focusRing, inputCls, pageSubCls, pageTitleCls, pillBase, pillCyan, pillGold, pillGreen, pillGrey, surfaceCls,
  tileCls, tileLabelCls, tileNoteCls, tileValueCls,
} from '../_premium/look'

export type Contact = {
  name: string
  parentName: string | null
  parentEmail: string | null
  source: 'member' | 'camp' | 'trial'
  enrolled: boolean
  playerId?: string
  // camp/trial provenance (for the past/upcoming split)
  campLabel?: string | null   // e.g. "JAF Charity Camp"
  campDate?: string | null    // e.g. "13 Jul 2026"
  timing?: 'past' | 'upcoming' | null
}

type Tab = 'all' | 'enrolled' | 'camp' | 'trial'
type CampFilter = 'all' | 'past' | 'upcoming'

const SOURCE_PILL: Record<Contact['source'], { label: string; cls: string }> = {
  member: { label: 'Member', cls: pillGrey },
  camp: { label: 'Camp', cls: pillGold },
  trial: { label: 'Trial', cls: pillCyan },
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/)
  return ((parts[0]?.[0] || '') + (parts[1]?.[0] || '')).toUpperCase() || '?'
}

export default function ContactsClient({ contacts }: { contacts: Contact[]; orgSlug: string }) {
  const [tab, setTab] = useState<Tab>('all')
  const [campFilter, setCampFilter] = useState<CampFilter>('all')
  const [q, setQ] = useState('')

  const counts = useMemo(() => ({
    all: contacts.length,
    enrolled: contacts.filter(c => c.enrolled).length,
    camp: contacts.filter(c => c.source === 'camp').length,
    trial: contacts.filter(c => c.source === 'trial').length,
    campPast: contacts.filter(c => c.source === 'camp' && c.timing === 'past').length,
    campUpcoming: contacts.filter(c => c.source === 'camp' && c.timing === 'upcoming').length,
  }), [contacts])

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return contacts.filter(c => {
      if (tab === 'enrolled' && !c.enrolled) return false
      if (tab === 'camp' && c.source !== 'camp') return false
      if (tab === 'trial' && c.source !== 'trial') return false
      if (tab === 'camp' && campFilter !== 'all' && c.timing !== campFilter) return false
      if (needle && !(`${c.name} ${c.parentName || ''} ${c.parentEmail || ''} ${c.campLabel || ''}`.toLowerCase().includes(needle))) return false
      return true
    })
  }, [contacts, tab, campFilter, q])

  const TABS: { key: Tab; label: string; n: number }[] = [
    { key: 'all', label: 'All', n: counts.all },
    { key: 'enrolled', label: 'Enrolled', n: counts.enrolled },
    { key: 'camp', label: 'Camp only', n: counts.camp },
    { key: 'trial', label: 'Trial only', n: counts.trial },
  ]

  // Display-only: one clear status per row, from the same fields as before.
  // Camp and trial contacts are never enrolled (they are not players yet).
  const statusOf = (c: Contact): { label: string; cls: string } => {
    if (c.source === 'member') return c.enrolled ? { label: 'Enrolled', cls: pillGreen } : { label: 'Member, not enrolled', cls: pillGrey }
    return SOURCE_PILL[c.source]
  }
  const needsClass = counts.camp + counts.trial

  const TILES: { label: string; n: number; note: string; tone: string }[] = [
    { label: 'Total contacts', n: counts.all, note: 'members, camps and trials', tone: 'text-white' },
    { label: 'Enrolled', n: counts.enrolled, note: 'in a class now', tone: counts.enrolled > 0 ? 'text-[#8fd9b4]' : 'text-white' },
    { label: 'Camp only', n: counts.camp, note: 'booked a camp', tone: 'text-white' },
    { label: 'Trial only', n: counts.trial, note: 'booked a trial', tone: 'text-white' },
    { label: 'Needs a class', n: needsClass, note: 'camp and trial kids to add', tone: needsClass > 0 ? 'text-[#4ecde6]' : 'text-white' },
  ]

  return (
    <div className="space-y-6 text-white">
      <div className="min-w-0">
        <h1 className={pageTitleCls}>Contacts</h1>
        <p className={pageSubCls}>
          Everyone who&apos;s ever booked — members, camps and trials — in one place. Camp &amp; trial kids can be added straight into a class.
        </p>
      </div>

      {/* summary strip */}
      <section aria-label="Your contacts at a glance" data-testid="contacts-summary" className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 xl:grid-cols-5">
        {TILES.map((t, i) => (
          <div key={t.label} className={`${tileCls} ${i === TILES.length - 1 ? 'col-span-2 sm:col-span-1' : ''}`}>
            <p className={tileLabelCls}>{t.label}</p>
            <p className={`${tileValueCls} ${t.tone}`}>{t.n}</p>
            <p className={tileNoteCls}>{t.note}</p>
          </div>
        ))}
      </section>

      <section className={`${surfaceCls} overflow-hidden`}>
        {/* toolbar: tabs + search */}
        <div className="flex flex-col gap-3 border-b border-white/[0.06] p-3 sm:p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-0.5 lg:pb-0" role="tablist">
            <div className="flex h-10 shrink-0 items-center rounded-[11px] border border-white/[0.08] bg-[#0b1422] p-1">
              {TABS.map(t => (
                <button
                  key={t.key}
                  role="tab"
                  aria-selected={tab === t.key}
                  onClick={() => setTab(t.key)}
                  className={`flex h-full items-center gap-1.5 whitespace-nowrap rounded-[8px] px-3 text-[13px] font-semibold transition-all ${focusRing} ${
                    tab === t.key ? 'bg-[#1b2b44] text-white shadow-[0_1px_0_rgba(255,255,255,0.05)_inset]' : 'text-[#8c9ab0] hover:text-white'
                  }`}
                >
                  {t.label}
                  <span className={`tabular-nums text-[12px] font-medium ${tab === t.key ? 'text-[#4ecde6]' : 'text-[#5f6f88]'}`}>{t.n}</span>
                </button>
              ))}
            </div>
          </div>

          {/* search */}
          <div className="relative w-full lg:max-w-sm">
            <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5f6f88]" />
            <input
              value={q}
              onChange={e => setQ(e.target.value)}
              placeholder="Search a child name or parent email…"
              className={`${inputCls} h-10 pl-10`}
            />
          </div>
        </div>

        {/* camp past/upcoming sub-filter — only on the Camp tab */}
        {tab === 'camp' && (
          <div className="flex flex-wrap items-center gap-2 border-b border-white/[0.06] px-4 py-3 sm:px-5">
            <span className="text-xs text-[#8c9ab0]">Show:</span>
            {([
              { key: 'all', label: 'All camps', n: counts.camp },
              { key: 'past', label: 'Past — re-engage', n: counts.campPast },
              { key: 'upcoming', label: 'Upcoming — live', n: counts.campUpcoming },
            ] as { key: CampFilter; label: string; n: number }[]).map(f => (
              <button
                key={f.key}
                onClick={() => setCampFilter(f.key)}
                className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors ${focusRing} ${
                  campFilter === f.key
                    ? 'border-[#d8a95a]/40 bg-[#d8a95a]/10 text-[#e2bc7a]'
                    : 'border-white/[0.08] text-[#a9b6ca] hover:border-white/[0.16] hover:text-white'
                }`}
              >
                {f.label} <span className="tabular-nums opacity-70">{f.n}</span>
              </button>
            ))}
          </div>
        )}

        {/* list */}
        <div className="divide-y divide-white/[0.05]">
          {rows.length === 0 ? (
            <div className="flex flex-col items-center px-6 py-14 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#4ecde6]/25 bg-[#4ecde6]/10 text-[#4ecde6]">
                <UsersIcon className="h-6 w-6" />
              </span>
              <p className="mt-4 text-sm text-[#a9b6ca]">No contacts match.</p>
            </div>
          ) : (
            rows.map((c, i) => {
              const pill = statusOf(c)
              const canAdd = c.source !== 'member'
              return (
                <div key={i} className="group flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-white/[0.025] sm:gap-4 sm:px-5">
                  <div className="grid h-10 w-10 flex-shrink-0 place-items-center rounded-full border border-white/[0.08] bg-[#1b2b44] text-[13px] font-semibold text-[#c4cfdf]">
                    {initials(c.name)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="truncate text-[14px] font-semibold text-white">{c.name}</span>
                      <span className={`${pillBase} ${pill.cls} hidden sm:inline-flex`}>{pill.label}</span>
                    </div>
                    <div className="truncate text-[13px] text-[#8c9ab0]">
                      {c.parentName || 'Unknown parent'}{c.parentEmail ? ` · ${c.parentEmail}` : ''}
                    </div>
                    {c.source === 'camp' && c.campLabel && (
                      <div className="mt-0.5 truncate text-[12px]">
                        <span className={c.timing === 'upcoming' ? 'font-semibold text-[#8fd9b4]' : 'font-semibold text-[#e2bc7a]'}>
                          {c.timing === 'upcoming' ? 'Upcoming' : 'Past'}
                        </span>
                        <span className="text-[#6f7f98]"> · {c.campLabel}{c.campDate ? ` · ${c.campDate}` : ''}</span>
                      </div>
                    )}
                    <span className={`${pillBase} ${pill.cls} mt-1.5 sm:hidden`}>{pill.label}</span>
                  </div>
                  {canAdd && (
                    <button
                      onClick={() => alert(`"Add to class" for ${c.name} — wiring the promote flow next.`)}
                      className={`inline-flex h-9 flex-shrink-0 items-center gap-1.5 rounded-[10px] bg-[#4ecde6] px-3 text-[13px] font-semibold text-[#04141a] transition hover:bg-[#7fdcee] ${focusRing}`}
                    >
                      <PlusIcon className="h-3.5 w-3.5" strokeWidth={2.5} />
                      Add to class
                    </button>
                  )}
                </div>
              )
            })
          )}
        </div>
        <div className="border-t border-white/[0.06] px-5 py-3">
          <p className="text-xs tabular-nums text-[#6f7f98]">{rows.length} shown</p>
        </div>
      </section>
    </div>
  )
}
