'use client'

import { useState, useRef, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { logAudit } from '@/lib/audit'
import GroupForm from './GroupForm'
import { CLASS_ROW_GRID } from './class-row-grid'

const CLASS_TYPE_BADGES: Record<string, { label: string; bg: string; text: string }> = {
  group: { label: 'Group', bg: 'bg-blue-500/20', text: 'text-blue-400' },
  small_group: { label: 'Small Group', bg: 'bg-purple-500/20', text: 'text-purple-400' },
  '1-2-1': { label: '1-2-1', bg: 'bg-amber-500/20', text: 'text-amber-400' },
  '2-1': { label: '2-1 Pair', bg: 'bg-orange-500/20', text: 'text-orange-400' },
  gk: { label: 'GK Training', bg: 'bg-yellow-500/20', text: 'text-yellow-400' },
  soccer_tots: { label: 'Soccer Tots', bg: 'bg-pink-500/20', text: 'text-pink-400' },
  academy: { label: 'Academy', bg: 'bg-indigo-500/20', text: 'text-indigo-400' },
  accelerator: { label: 'Accelerator', bg: 'bg-rose-500/20', text: 'text-rose-400' },
  elite: { label: 'Elite', bg: 'bg-violet-500/20', text: 'text-violet-400' },
  camp: { label: 'Football Camp', bg: 'bg-green-500/20', text: 'text-green-400' },
  trial: { label: 'Trial', bg: 'bg-cyan-500/20', text: 'text-cyan-400' },
  girls: { label: 'Girls Only', bg: 'bg-fuchsia-500/20', text: 'text-fuchsia-400' },
  adults: { label: 'Adults', bg: 'bg-slate-500/20', text: 'text-slate-400' },
}

interface GroupData {
  id: string
  name: string
  day_of_week: string | null
  time_slot: string | null
  end_time: string | null
  location: string | null
  coach_id: string | null
  extra_coach_ids?: string[] | null
  max_capacity: number
  age_group: string | null
  description: string | null
  price_per_session: number | null
  trial_price?: number | null
  class_type?: string | null
  short_description?: string | null
  long_description?: string | null
  benefits?: string[] | null
  suitable_for?: string | null
  what_to_bring?: string | null
  image_url?: string | null
  is_featured?: boolean | null
  // Phase 1B — optional link to public.terms.
  term_id?: string | null
  // Class publish/unpublish (migration 103). false => hidden from public
  // booking surfaces; records and enrolled families keep working. Absent/true
  // => visible, so existing classes behave exactly as before.
  is_published?: boolean | null
}

export default function GroupCard({
  group,
  coachName,
  enrolled,
  isAdmin,
  coaches,
  orgId,
  waitlistCount = 0,
  orgSlug = '',
  terms = [],
  noPrice = false,
  planPrice = null,
  variant = 'card',
}: {
  group: GroupData
  coachName: string | null
  enrolled: number
  isAdmin: boolean
  coaches: { id: string; full_name: string }[]
  orgId: string
  waitlistCount?: number
  orgSlug?: string
  // Phase 1B — passed through to inline edit form.
  terms?: { id: string; name: string; start_date: string; end_date: string }[]
  /** No price fits this class: parents can't join or pay (src/lib/class-prices.ts). */
  noPrice?: boolean
  /** Lowest on-sale plan price for this class (row view's Price column). */
  planPrice?: { amount: number; interval: string | null; many: boolean } | null
  /** 'row' = one line in the Classes week list (Nov 2026 premium look). */
  variant?: 'card' | 'row'
}) {
  const router = useRouter()
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  // Absent column (pre-migration) or true => published. Only an explicit false hides it.
  const isPublished = group.is_published !== false
  const [linkCopied, setLinkCopied] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  // Close menu when clicking outside
  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false)
      }
    }
    if (menuOpen) document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [menuOpen])

  function handleCopyLink() {
    const url = `${window.location.origin}/book/${orgSlug}/class/${group.id}`
    navigator.clipboard.writeText(url).then(() => {
      setLinkCopied(true)
      setTimeout(() => setLinkCopied(false), 2000)
    }).catch(() => {
      const input = document.createElement('input')
      input.value = url
      document.body.appendChild(input)
      input.select()
      document.execCommand('copy')
      document.body.removeChild(input)
      setLinkCopied(true)
      setTimeout(() => setLinkCopied(false), 2000)
    })
  }

  async function handleShareLink() {
    const url = `${window.location.origin}/book/${orgSlug}/class/${group.id}`
    if (navigator.share) {
      try {
        await navigator.share({
          title: group.name,
          text: `Book ${group.name} — ${group.day_of_week || ''} ${group.time_slot || ''}`,
          url,
        })
      } catch { /* user cancelled */ }
    } else {
      handleCopyLink()
    }
  }

  // Capacity 0 = open for the waiting list only. Guard the division so the
  // bar doesn't render NaN%; the class simply shows as full-with-a-queue.
  const waitlistOnly = group.max_capacity === 0
  const spotsLeft = Math.max(0, group.max_capacity - enrolled)
  const fillPercent = waitlistOnly ? 100 : Math.min(100, Math.round((enrolled / group.max_capacity) * 100))
  const isFull = enrolled >= group.max_capacity
  const isNearFull = fillPercent >= 70 && !isFull
  const isWarning = fillPercent > 90 && !isFull

  const typeBadge = CLASS_TYPE_BADGES[group.class_type || 'group'] || CLASS_TYPE_BADGES.group

  async function handleTogglePublish() {
    setPublishing(true)
    const supabase = createClient()
    const next = !isPublished
    const { error } = await supabase
      .from('training_groups')
      .update({ is_published: next })
      .eq('id', group.id)
    if (error) {
      alert(error.message)
    } else {
      await logAudit({
        action: next ? 'group.published' : 'group.unpublished',
        entityType: 'group',
        entityId: group.id,
        details: { name: group.name },
      })
      setMenuOpen(false)
      router.refresh()
    }
    setPublishing(false)
  }

  async function handleDelete() {
    setDeleting(true)
    const supabase = createClient()
    const { error } = await supabase.from('training_groups').delete().eq('id', group.id)
    if (error) {
      // 23503 = foreign-key violation: the 097 RESTRICT constraints block
      // deleting a class that still has enrolment / attendance / session-note
      // history (and NO ACTION FKs like targeted announcements surface the
      // same code).
      if (error.code === '23503') {
        alert(
          `"${group.name}" can't be deleted — it has attendance/register history from past sessions, which is kept on purpose. ` +
          'Use "Unpublish class" from the menu instead: parents stop seeing it, it moves to the Hidden list on this page, and its records stay intact.'
        )
      } else {
        alert(error.message)
      }
      setDeleting(false)
    } else {
      await logAudit({
        action: 'group.deleted',
        entityType: 'group',
        entityId: group.id,
        details: { name: group.name },
      })
      router.refresh()
    }
  }

  if (editing) {
    return (
      <GroupForm
        coaches={coaches}
        orgId={orgId}
        editGroup={group}
        onClose={() => setEditing(false)}
        terms={terms}
      />
    )
  }

  // The ⋯ menu (edit, view players, QR, publish, delete) — shared by the card and the row.
  const menu = (isAdmin && (
            <div ref={menuRef} className="relative">
              <button
                onClick={() => setMenuOpen((v) => !v)}
                className="w-9 h-9 flex items-center justify-center rounded-[9px] bg-[#142236] text-[#c4cfdf] hover:text-white hover:bg-[#1b2b44] transition-colors"
                aria-label="Actions"
              >
                <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
                  <path d="M10 6a2 2 0 110-4 2 2 0 010 4zM10 12a2 2 0 110-4 2 2 0 010 4zM10 18a2 2 0 110-4 2 2 0 010 4z" />
                </svg>
              </button>
              {menuOpen && (
                <div className="absolute right-0 top-9 z-20 w-44 bg-[#142236] border border-[#293b58] rounded-xl shadow-xl py-1 text-sm">
                  <button
                    onClick={() => { setEditing(true); setMenuOpen(false) }}
                    className="w-full text-left px-3 py-2 hover:bg-white/5 text-white/80 flex items-center gap-2"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" /></svg>
                    Edit class
                  </button>
                  {/* Sprint 8a: repoint to class detail page (the global
                      Enrolments page silently ignored ?group=, so admins
                      were dropped into every other class's enrolments and
                      eventually funnelled to Delete Player). The class
                      detail page filters to this class and hosts the new
                      Remove-from-class action per row. */}
                  <Link
                    href={`/dashboard/groups/${group.id}`}
                    onClick={() => setMenuOpen(false)}
                    className="w-full text-left px-3 py-2 hover:bg-white/5 text-white/80 flex items-center gap-2"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" /></svg>
                    View players
                  </Link>
                  <Link
                    href={`/dashboard/attendance/qr/${group.id}`}
                    onClick={() => setMenuOpen(false)}
                    className="w-full text-left px-3 py-2 hover:bg-white/5 text-white/80 flex items-center gap-2"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M3 3h7v7H3V3zm11 0h7v7h-7V3zm-11 11h7v7H3v-7zm14 3.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5zm0 0v3.5m0-10V7" /></svg>
                    QR check-in
                  </Link>
                  <div className="h-px bg-white/5 my-1" />
                  <button
                    onClick={handleTogglePublish}
                    disabled={publishing}
                    className={`w-full text-left px-3 py-2 hover:bg-white/5 flex items-center gap-2 disabled:opacity-50 ${isPublished ? 'text-white/80' : 'text-[#4ecde6]'}`}
                  >
                    {isPublished ? (
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" /></svg>
                    ) : (
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /><path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" /></svg>
                    )}
                    {publishing ? '...' : isPublished ? 'Unpublish class' : 'Publish class'}
                  </button>
                  {!confirmDelete ? (
                    <button
                      onClick={() => setConfirmDelete(true)}
                      className="w-full text-left px-3 py-2 hover:bg-red-500/10 text-red-400 flex items-center gap-2"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6M1 7h22M9 7V4a1 1 0 011-1h4a1 1 0 011 1v3" /></svg>
                      Delete class
                    </button>
                  ) : (
                    <div className="px-3 py-2 flex items-center gap-2">
                      <button
                        onClick={handleDelete}
                        disabled={deleting}
                        className="flex-1 py-1.5 rounded-lg text-xs font-bold bg-red-500 text-white hover:bg-red-600 disabled:opacity-50 transition-colors"
                      >
                        {deleting ? '...' : 'Confirm delete'}
                      </button>
                      <button
                        onClick={() => setConfirmDelete(false)}
                        className="py-1.5 px-3 rounded-lg text-xs text-white/60 hover:text-white"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          ))

  // One quiet chip. Nearly full is good news, so nothing here is red.
  const chipBase = 'px-2 py-0.5 rounded-full text-[10px] font-semibold border'
  const statusChip = waitlistOnly ? (
    <span className={`${chipBase} border-[#d8a95a]/40 text-[#d8a95a]`} title="Capacity is 0 — parents can only join the waiting list">Waiting list only</span>
  ) : isFull ? (
    <span className={`${chipBase} border-[#293b58] text-[#93a2ba]`}>Full</span>
  ) : isWarning || isNearFull ? (
    <span className={`${chipBase} border-[#d8a95a]/40 text-[#d8a95a]`}>{spotsLeft} left</span>
  ) : (
    <span className={`${chipBase} border-[#67c79a]/40 text-[#67c79a]`}>Open</span>
  )

  if (variant === 'row') {
    const [start, end] = (group.time_slot || '').split(/\s*[–-]\s*/)
    const placesLabel = isFull ? 'Full' : waitlistOnly ? 'Waiting list only' : fillPercent >= 85 ? 'Nearly full' : `${spotsLeft} ${spotsLeft === 1 ? 'place' : 'places'} left`
    const tone = isFull ? 'red' : waitlistOnly || fillPercent >= 85 ? 'gold' : 'cyan'
    // What stops this class being ready, in plain words (4 Dec 2026: one clear
    // "Finish setting up" line instead of + Add prompts scattered across the row).
    const missing = [
      !group.day_of_week && 'a day',
      !group.time_slot && 'a time',
      !group.location && 'a venue',
      !group.coach_id && 'a coach',
      noPrice && 'a price',
    ].filter(Boolean) as string[]
    const needsList = missing.length > 1 ? `${missing.slice(0, -1).join(', ')} and ${missing[missing.length - 1]}` : missing[0]
    const unfinished = isAdmin && missing.length > 0
    // Only a missing price? The fix is on the class's prices page, not the class form.
    const onlyPrice = missing.length === 1 && noPrice
    const money = (n: number) => `£${n % 1 ? n.toFixed(2) : n.toFixed(0)}`
    const per = (i: string | null) => (i === 'month' ? ' / month' : i === 'quarter' ? ' / quarter' : i === 'year' ? ' / year' : i === 'week' ? ' / week' : '')
    const sessionPrice = group.price_per_session != null && Number(group.price_per_session) > 0 ? Number(group.price_per_session) : null
    return (
      <div className={`grid grid-cols-[72px_minmax(0,1fr)] items-center gap-x-4 gap-y-3 border-t border-white/[0.05] py-4 first:border-t-0 lg:gap-x-5 ${CLASS_ROW_GRID}`} data-testid="class-row" data-unfinished={unfinished ? 'true' : undefined}>
        <div className="flex flex-col">
          {group.day_of_week
            ? <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#8c9ab0]">{group.day_of_week.slice(0, 3)}</span>
            : <span className="text-[11px] font-semibold text-[#e2bc7a]">No day set</span>}
          <span className="font-display text-[15px] font-bold tabular-nums text-white">{start || <span className="text-[#5b6c86]">—</span>}</span>
          {end && <span className="text-xs tabular-nums text-[#8c9ab0]">to {end}</span>}
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Link href={`/dashboard/groups/${group.id}`} className="truncate text-[15px] font-semibold text-white transition-colors hover:text-[#4ecde6]">{group.name}</Link>
            {group.age_group && <span className="rounded-md bg-[#1b2b44] px-1.5 py-0.5 text-[11px] font-semibold text-[#c4cfdf]">{group.age_group}</span>}
            {!isPublished && <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-[11px] font-semibold text-white/70">Hidden</span>}
            {group.is_featured && <span className="rounded-md bg-yellow-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-yellow-300">Featured</span>}
          </div>
          {group.location && <p className="mt-0.5 truncate text-[12.5px] text-[#8c9ab0]">{group.location}<span className="lg:hidden">{coachName ? ` · ${coachName}` : ''}</span></p>}
          {!group.location && !unfinished && <p className="mt-0.5 truncate text-[12.5px] text-[#7d8ba3]">Venue to be confirmed</p>}
          {unfinished && (
            <p className="mt-1 flex items-center gap-1.5 text-[12.5px] font-medium text-[#e2bc7a]" data-testid={noPrice ? 'class-card-no-price' : 'class-row-needs'}>
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#e2bc7a]" aria-hidden />
              Needs {needsList}
            </p>
          )}
        </div>
        <div className="hidden truncate text-[13px] lg:block">
          {coachName ? <span className="text-[#c4cfdf]">{coachName}</span> : <span className="text-[#5b6c86]">No coach yet</span>}
        </div>
        <div className="hidden text-sm tabular-nums lg:block">
          {planPrice
            ? <span className="font-display font-bold text-[#c4cfdf]">{planPrice.many && <span className="font-sans text-xs font-medium text-[#8c9ab0]">from </span>}{money(planPrice.amount)}<span className="font-sans text-xs font-medium text-[#8c9ab0]">{per(planPrice.interval)}</span></span>
            : sessionPrice != null
              ? <span className="font-display font-bold text-[#c4cfdf]">{money(sessionPrice)}<span className="font-sans text-xs font-medium text-[#8c9ab0]"> / session</span></span>
              : <span className="text-[13px] text-[#5b6c86]">{isAdmin ? 'No price' : '—'}</span>}
        </div>
        <div className="col-span-2 flex flex-col gap-1.5 lg:col-span-1">
          <div className="flex items-baseline justify-between gap-3 text-[12.5px]">
            <span className={`font-semibold ${tone === 'red' ? 'text-[#f3a29d]' : tone === 'gold' ? 'text-[#e2bc7a]' : 'text-[#a9b6ca]'}`}>
              {placesLabel}{waitlistCount > 0 && <span className="ml-1 text-[#e2bc7a]">· {waitlistCount} waiting</span>}
            </span>
            <span className="tabular-nums"><span className="font-display text-[15px] font-bold text-white">{enrolled}</span><span className="text-[#8c9ab0]"> / {group.max_capacity}</span></span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-[#1b2b44]">
            <div className={`h-2 rounded-full ${tone === 'red' ? 'bg-[#ef8a84]' : tone === 'gold' ? 'bg-[#d8a95a]' : 'bg-[#4ecde6]'}`} style={{ width: `${enrolled > 0 ? Math.max(4, fillPercent) : 0}%` }} />
          </div>
        </div>
        <div className="col-span-2 flex items-center justify-end gap-1.5 lg:col-span-1">
          {unfinished
            ? (onlyPrice
              ? <Link href={`/dashboard/groups/${group.id}/plans`} className="inline-flex h-9 items-center rounded-[9px] bg-[#d8a95a] px-3 text-[13px] font-semibold text-[#1a1206] transition-colors hover:bg-[#e2bc7a]">Add a price</Link>
              : <button type="button" onClick={() => setEditing(true)} className="inline-flex h-9 items-center rounded-[9px] bg-[#d8a95a] px-3 text-[13px] font-semibold text-[#1a1206] transition-colors hover:bg-[#e2bc7a]" data-testid="class-row-finish">Finish set-up</button>)
            : <Link href={`/dashboard/groups/${group.id}`} className="inline-flex h-9 items-center rounded-[9px] bg-[#142236] px-3 text-[13px] font-medium text-white transition-colors hover:bg-[#1b2b44]">Register</Link>}
          {isAdmin && orgSlug && (
            <button type="button" onClick={handleCopyLink} aria-label="Copy booking link" title={linkCopied ? 'Link copied' : 'Copy booking link'} className={`inline-flex h-9 items-center justify-center rounded-[9px] bg-[#142236] px-2.5 text-[13px] font-medium transition-colors hover:bg-[#1b2b44] ${linkCopied ? 'text-[#7fd4ab]' : 'text-[#c4cfdf]'}`}>
              {linkCopied ? 'Copied' : (
                <svg className="h-[15px] w-[15px]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" aria-hidden><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></svg>
              )}
            </button>
          )}
          {menu}
        </div>
      </div>
    )
  }

  return (
    <div className="rounded-[18px] border border-white/[0.06] bg-[#0f1a2b] shadow-[0_18px_40px_rgba(0,0,0,0.32)] p-5 hover:border-[#293b58] transition-all relative flex flex-col ">
      {/* Top row — badges + overflow menu */}
      <div className="flex items-start justify-between mb-3 gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {group.is_featured && (
            <span className="inline-flex items-center gap-1 rounded-full border border-yellow-500/30 bg-yellow-500/15 px-2 py-0.5 text-[10px] font-bold text-yellow-400">
              <svg className="h-2.5 w-2.5" fill="currentColor" viewBox="0 0 20 20"><path d="M10 1.5l2.47 5 5.53.8-4 3.9.94 5.5L10 14.1l-4.94 2.6.94-5.5-4-3.9 5.53-.8z"/></svg>
              Featured
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          {!isPublished && (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white/10 text-white/60 border border-white/20">HIDDEN</span>
          )}
          {statusChip}
          {menu}
        </div>
      </div>

      {/* Title + description */}
      <Link href={`/dashboard/groups/${group.id}`} className="block group/title">
        <h3 className="font-display text-[17px] font-bold text-white group-hover/title:text-[#4ecde6] transition-colors leading-tight">
          {group.name}
        </h3>
      </Link>
      {noPrice && (
        <Link href={`/dashboard/groups/${group.id}/plans`} data-testid="class-card-no-price" className="mt-1 inline-block rounded-md border border-red-500/50 bg-red-500/15 px-2 py-0.5 text-[11px] font-bold text-red-300 hover:bg-red-500/25">
          No price set — add one
        </Link>
      )}
      <p className="mt-0.5 text-[11px] font-semibold uppercase tracking-wide text-white/55">
        {typeBadge.label}{group.age_group ? ` · ${group.age_group}` : ''}
      </p>
      <p className="text-xs text-white/60 mt-1 line-clamp-2 min-h-[32px]">
        {group.short_description || group.description || (
          <span className="italic text-white/45">No description yet — add one to help parents choose this class.</span>
        )}
      </p>

      {/* Details — only rows that exist; gaps roll up into one setup chip */}
      <div className="mt-3 space-y-1.5 text-sm">
        {group.time_slot && (
          <div className="flex items-center gap-2 text-white/70">
            <svg className="w-3.5 h-3.5 text-white/50 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" />
            </svg>
            <span>{group.time_slot}</span>
          </div>
        )}
        {group.location && (
          <div className="flex items-center gap-2 text-white/70">
            <svg className="w-3.5 h-3.5 text-white/50 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M17.657 16.657L13.414 20.9a2 2 0 01-2.828 0l-4.243-4.243a8 8 0 1111.314 0z" />
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
            <span>{group.location}</span>
          </div>
        )}
        {coachName && (
          <div className="flex items-center gap-2 text-white/70">
            <svg className="w-3.5 h-3.5 text-white/50 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
            </svg>
            <span>{coachName}</span>
          </div>
        )}
        {isAdmin && (!group.time_slot || !group.location || !coachName) && (
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[10.5px] font-bold text-amber-300">
              <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" d="M12 9v4m0 4h.01" /><path strokeLinecap="round" strokeLinejoin="round" d="M10.3 3.9L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z" /></svg>
              Finish setup — {[!group.time_slot && 'time', !group.location && 'venue', !coachName && 'coach'].filter(Boolean).join(', ')}
            </span>
          </div>
        )}
        {group.price_per_session != null && Number(group.price_per_session) > 0 && (
          <div className="flex items-center gap-2 text-white/70">
            <svg className="w-3.5 h-3.5 text-white/50 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1" />
            </svg>
            <span>&pound;{Number(group.price_per_session).toFixed(2)} / session</span>
          </div>
        )}
      </div>

      {/* Capacity bar */}
      <div className="mt-auto pt-4">
        <div className="flex items-center justify-between mb-1.5">
          <span className={`text-[12.5px] font-semibold ${isFull ? 'text-[#f3a29d]' : fillPercent >= 85 ? 'text-[#e2bc7a]' : 'text-[#8c9ab0]'}`}>
            {isFull ? 'Full' : waitlistOnly ? 'Waiting list only' : fillPercent >= 85 ? 'Nearly full' : `${Math.max(0, (group.max_capacity || 0) - enrolled)} places left`}
          </span>
          <span className="font-display text-[13px] font-bold tabular-nums text-[#eef2f9]">
            {enrolled} / {group.max_capacity}
          </span>
        </div>
        <div className="w-full bg-[#1b2b44] rounded-full h-1.5">
          <div
            className={`h-1.5 rounded-full transition-all duration-500 ${isFull ? 'bg-[#ef8a84]' : fillPercent >= 85 ? 'bg-[#d8a95a]' : 'bg-[#4ecde6]'}`}
            style={{ width: `${fillPercent}%` }}
          />
        </div>
        {isFull && (
          <p className="text-[10px] text-[#93a2ba] font-medium mt-1.5">
            Full — new players go on the waiting list
            {waitlistCount > 0 && <span className="ml-1 text-[#d8a95a]">({waitlistCount} waiting)</span>}
          </p>
        )}
      </div>

      {/* Share — one tidy row, admin only */}
      {isAdmin && orgSlug && (
        <div className="mt-4 pt-3 border-t border-[#1d2c42] flex items-center gap-2">
          <button
            onClick={handleCopyLink}
            className="flex-1 flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold text-white/50 transition-colors hover:bg-white/[0.06] hover:text-[#4ecde6]"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
            </svg>
            {linkCopied ? 'Link copied!' : 'Copy booking link'}
          </button>
          <button
            onClick={handleShareLink}
            className="py-2 px-3 rounded-lg text-xs font-semibold bg-white/5 text-white/60 hover:bg-white/10 hover:text-white transition-colors"
            title="Share"
            aria-label="Share"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" />
            </svg>
          </button>
        </div>
      )}
    </div>
  )
}
