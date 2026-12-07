'use client'

import { useState, useMemo } from 'react'
import { PALETTE_ICON_PATHS } from '@/components/ui/PaletteIcon'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

interface Lead {
  id: string
  organisation_id: string
  source: string
  first_name: string
  last_name: string | null
  email: string | null
  phone: string | null
  child_name: string | null
  child_age: number | null
  interested_in: string | null
  status: string
  notes: string | null
  assigned_to: string | null
  follow_up_date: string | null
  lost_reason: string | null
  created_at: string
  updated_at: string
}

interface TeamMember {
  id: string
  full_name: string
  email: string
  role: string
}

interface TrainingGroup {
  id: string
  name: string
}

interface Props {
  leads: Lead[]
  teamMembers: TeamMember[]
  trainingGroups: TrainingGroup[]
  orgId: string
  orgName: string
}

/* ------------------------------------------------------------------ */
/*  Constants                                                          */
/* ------------------------------------------------------------------ */

const STATUSES = ['new', 'contacted', 'trial_booked', 'trial_attended', 'enrolled', 'lost'] as const
type Status = typeof STATUSES[number]

// Dec 2026 premium look: one accent (cyan) for new enquiries, quiet grey for the middle
// steps, gold for "came to a trial, not joined yet", green for joined, soft red for lost.
const STATUS_CONFIG: Record<Status, { label: string; color: string; bg: string; border: string; dot: string }> = {
  new:             { label: 'New',             color: 'text-[#4ecde6]', bg: 'bg-[#4ecde6]/10',   border: 'border-[#4ecde6]/30',  dot: 'bg-[#4ecde6]' },
  contacted:       { label: 'Contacted',       color: 'text-[#c4cfdf]', bg: 'bg-white/[0.05]',   border: 'border-white/[0.10]',  dot: 'bg-[#8c9ab0]' },
  trial_booked:    { label: 'Trial Booked',    color: 'text-[#c4cfdf]', bg: 'bg-white/[0.05]',   border: 'border-white/[0.10]',  dot: 'bg-[#c4cfdf]' },
  trial_attended:  { label: 'Trial Attended',  color: 'text-[#e2bc7a]', bg: 'bg-[#d8a95a]/10',   border: 'border-[#d8a95a]/30',  dot: 'bg-[#d8a95a]' },
  enrolled:        { label: 'Enrolled',        color: 'text-[#7fd4ab]', bg: 'bg-[#67c79a]/10',   border: 'border-[#67c79a]/30',  dot: 'bg-[#7fd4ab]' },
  lost:            { label: 'Lost',            color: 'text-[#f3a29d]', bg: 'bg-[#ef8a84]/10',   border: 'border-[#ef8a84]/30',  dot: 'bg-[#ef8a84]' },
}

const SOURCES = ['manual', 'facebook', 'website', 'phone', 'walk_in', 'referral'] as const

const SOURCE_LABELS: Record<string, string> = {
  manual: 'Manual', facebook: 'Facebook', website: 'Website',
  phone: 'Phone', walk_in: 'Walk-in', referral: 'Referral',
  camp_waitlist: 'Camp waiting list',
  abandoned_checkout: 'Didn\'t finish paying',
}

const LOST_REASONS = [
  'Too expensive', 'Location', 'Timing', 'Chose competitor', 'No response', 'Other',
]

/* ------------------------------------------------------------------ */
/*  Inline SVG icons                                                   */
/* ------------------------------------------------------------------ */

function IconPlus() {
  return <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M8 3v10M3 8h10" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>
}
function IconList() {
  return <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M2 4h12M2 8h12M2 12h12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg>
}
function IconBoard() {
  return <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><rect x="1" y="2" width="4" height="12" rx="1" stroke="currentColor" strokeWidth="1.5"/><rect x="6" y="2" width="4" height="8" rx="1" stroke="currentColor" strokeWidth="1.5"/><rect x="11" y="2" width="4" height="10" rx="1" stroke="currentColor" strokeWidth="1.5"/></svg>
}
function IconClose() {
  return <svg width="20" height="20" viewBox="0 0 20 20" fill="none"><path d="M5 5l10 10M15 5L5 15" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>
}
function IconChevronRight() {
  return <svg width="14" height="14" viewBox="0 0 14 14" fill="none"><path d="M5 3l4 4-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
}
function IconChevronLeft() {
  return <svg width="14" height="14" viewBox="0 0 14 14" fill="none"><path d="M9 3L5 7l4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
}
function IconUser() {
  return <svg width="14" height="14" viewBox="0 0 14 14" fill="none"><circle cx="7" cy="5" r="2.5" stroke="currentColor" strokeWidth="1.2"/><path d="M2.5 12.5c0-2.5 2-4 4.5-4s4.5 1.5 4.5 4" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/></svg>
}
function IconEmail() {
  return <svg width="14" height="14" viewBox="0 0 14 14" fill="none"><rect x="1" y="3" width="12" height="8" rx="1.5" stroke="currentColor" strokeWidth="1.2"/><path d="M1.5 3.5l5.5 4 5.5-4" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/></svg>
}
function IconDownload() {
  return <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M8 2v8M5 7l3 3 3-3M3 12h10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
}
function IconCheck() {
  return <svg width="14" height="14" viewBox="0 0 14 14" fill="none"><path d="M3 7l3 3 5-5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
}
function IconCalendar() {
  return <svg width="14" height="14" viewBox="0 0 14 14" fill="none"><rect x="1.5" y="2.5" width="11" height="10" rx="1.5" stroke="currentColor" strokeWidth="1.2"/><path d="M1.5 5.5h11M4.5 1v2.5M9.5 1v2.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/></svg>
}

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

function daysSince(dateStr: string): number {
  return Math.floor((Date.now() - new Date(dateStr).getTime()) / 86400000)
}

function formatDate(dateStr: string | null): string {
  if (!dateStr) return '-'
  return new Date(dateStr).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

function isOverdue(dateStr: string | null): boolean {
  if (!dateStr) return false
  const d = new Date(dateStr)
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  d.setHours(0, 0, 0, 0)
  return d < today
}

function isDueToday(dateStr: string | null): boolean {
  if (!dateStr) return false
  const d = new Date(dateStr)
  const today = new Date()
  return d.toDateString() === today.toDateString()
}

function isFollowUpDue(dateStr: string | null): boolean {
  return isOverdue(dateStr) || isDueToday(dateStr)
}

/* ------------------------------------------------------------------ */
/*  Main component                                                     */
/* ------------------------------------------------------------------ */

export default function LeadsPipeline({ leads: initialLeads, teamMembers, trainingGroups, orgId, orgName }: Props) {
  const router = useRouter()
  const [view, setView] = useState<'pipeline' | 'list'>('pipeline')
  const [leads, setLeads] = useState(initialLeads)
  const [showAddModal, setShowAddModal] = useState(false)
  const [showQuickAdd, setShowQuickAdd] = useState(false)
  const [quickName, setQuickName] = useState('')
  const [quickPhone, setQuickPhone] = useState('')
  const [detailLead, setDetailLead] = useState<Lead | null>(null)
  const [saving, setSaving] = useState(false)
  const [importing, setImporting] = useState(false)
  const [importResult, setImportResult] = useState<string | null>(null)
  const [showOverdueOnly, setShowOverdueOnly] = useState(false)
  const [selectedLeads, setSelectedLeads] = useState<Set<string>>(new Set())
  const [bulkStatus, setBulkStatus] = useState<string>('')

  /* ---- Stats ---- */
  const stats = useMemo(() => {
    const now = new Date()
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1)
    const thisMonth = leads.filter(l => new Date(l.created_at) >= monthStart)
    const enrolled = leads.filter(l => l.status === 'enrolled')
    const avgDays = enrolled.length > 0
      ? Math.round(enrolled.reduce((sum, l) => sum + daysSince(l.created_at), 0) / enrolled.length)
      : 0
    const sourceCounts: Record<string, number> = {}
    leads.forEach(l => { sourceCounts[l.source] = (sourceCounts[l.source] || 0) + 1 })
    const maxSource = Math.max(...Object.values(sourceCounts), 1)
    const overdueCount = leads.filter(l => l.follow_up_date && isOverdue(l.follow_up_date) && l.status !== 'enrolled' && l.status !== 'lost').length
    const dueTodayCount = leads.filter(l => l.follow_up_date && isDueToday(l.follow_up_date) && l.status !== 'enrolled' && l.status !== 'lost').length
    return {
      thisMonth: thisMonth.length,
      conversionRate: leads.length > 0 ? Math.round((enrolled.length / leads.length) * 100) : 0,
      avgDaysToConvert: avgDays,
      sourceCounts,
      maxSource,
      overdueCount,
      dueTodayCount,
    }
  }, [leads])

  /* ---- Supabase mutations ---- */

  async function updateLead(id: string, updates: Partial<Lead>) {
    setSaving(true)
    const supabase = createClient()
    const { error } = await supabase.from('leads').update({ ...updates, updated_at: new Date().toISOString() }).eq('id', id)
    if (!error) {
      setLeads(prev => prev.map(l => l.id === id ? { ...l, ...updates, updated_at: new Date().toISOString() } : l))
      if (detailLead?.id === id) setDetailLead(prev => prev ? { ...prev, ...updates, updated_at: new Date().toISOString() } : null)
    }
    setSaving(false)
  }

  async function addLead(data: Partial<Lead>) {
    setSaving(true)
    const supabase = createClient()
    const { data: inserted, error } = await supabase.from('leads').insert({ ...data, organisation_id: orgId }).select().single()
    if (!error && inserted) {
      setLeads(prev => [inserted, ...prev])
    }
    setSaving(false)
    setShowAddModal(false)
  }

  async function quickAddLead(e: React.FormEvent) {
    e.preventDefault()
    if (!quickName.trim()) return
    const [firstName, ...lastParts] = quickName.trim().split(/\s+/)
    setSaving(true)
    const supabase = createClient()
    const { data: inserted, error } = await supabase.from('leads').insert({
      organisation_id: orgId,
      first_name: firstName,
      last_name: lastParts.join(' ') || null,
      phone: quickPhone.trim() || null,
      source: 'manual',
      status: 'new',
    }).select().single()
    if (!error && inserted) {
      setLeads(prev => [inserted, ...prev])
      setQuickName('')
      setQuickPhone('')
      setShowQuickAdd(false)
    }
    setSaving(false)
  }

  async function moveStatus(lead: Lead, direction: 'forward' | 'backward') {
    const idx = STATUSES.indexOf(lead.status as Status)
    if (direction === 'forward' && idx < STATUSES.length - 1) {
      await updateLead(lead.id, { status: STATUSES[idx + 1] })
    } else if (direction === 'backward' && idx > 0) {
      await updateLead(lead.id, { status: STATUSES[idx - 1] })
    }
  }

  /* ---- Import trial bookings as leads ---- */
  async function importTrials() {
    setImporting(true)
    setImportResult(null)
    try {
      const supabase = createClient()
      const { data: trials } = await supabase
        .from('trial_bookings')
        .select('*')
        .eq('organisation_id', orgId)
        .in('status', ['confirmed', 'attended'])

      if (!trials || trials.length === 0) {
        setImportResult('No trial bookings to import.')
        setImporting(false)
        return
      }

      const existingEmails = new Set(leads.filter(l => l.email).map(l => l.email!.toLowerCase()))
      const toImport = trials.filter(t => t.parent_email && !existingEmails.has(t.parent_email.toLowerCase()))

      if (toImport.length === 0) {
        setImportResult('All trial bookings already exist as leads.')
        setImporting(false)
        return
      }

      const rows = toImport.map(t => ({
        organisation_id: orgId,
        first_name: t.parent_name?.split(' ')[0] || 'Unknown',
        last_name: t.parent_name?.split(' ').slice(1).join(' ') || null,
        email: t.parent_email,
        phone: t.parent_phone || null,
        child_name: t.child_name || null,
        child_age: t.child_age || null,
        source: 'website',
        status: t.status === 'attended' ? 'trial_attended' : 'trial_booked',
        notes: 'Auto-imported from trial booking',
      }))

      const { data: inserted, error } = await supabase.from('leads').insert(rows).select()
      if (error) {
        setImportResult(`Error: ${error.message}`)
      } else if (inserted) {
        setLeads(prev => [...inserted, ...prev])
        setImportResult(`Imported ${inserted.length} lead${inserted.length === 1 ? '' : 's'} from trial bookings.`)
      }
    } catch {
      setImportResult('An error occurred during import.')
    }
    setImporting(false)
  }

  /* ---- Bulk status update ---- */
  async function bulkUpdateStatus(newStatus: string) {
    if (selectedLeads.size === 0 || !newStatus) return
    setSaving(true)
    const supabase = createClient()
    const ids = Array.from(selectedLeads)
    const { error } = await supabase.from('leads').update({ status: newStatus, updated_at: new Date().toISOString() }).in('id', ids)
    if (!error) {
      setLeads(prev => prev.map(l => ids.includes(l.id) ? { ...l, status: newStatus, updated_at: new Date().toISOString() } : l))
    }
    setSelectedLeads(new Set())
    setBulkStatus('')
    setSaving(false)
  }

  function toggleLeadSelection(id: string) {
    setSelectedLeads(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  /* ---- Filter leads ---- */
  const filteredLeads = useMemo(() => {
    if (!showOverdueOnly) return leads
    return leads.filter(l => isFollowUpDue(l.follow_up_date) && l.status !== 'enrolled' && l.status !== 'lost')
  }, [leads, showOverdueOnly])

  /* ---- Group leads by status ---- */
  const grouped = useMemo(() => {
    const map: Record<Status, Lead[]> = { new: [], contacted: [], trial_booked: [], trial_attended: [], enrolled: [], lost: [] }
    filteredLeads.forEach(l => {
      if (map[l.status as Status]) map[l.status as Status].push(l)
    })
    return map
  }, [filteredLeads])

  const memberName = (id: string | null) => {
    if (!id) return null
    return teamMembers.find(m => m.id === id)?.full_name || null
  }

  /* ------------------------------------------------------------------ */
  /*  Render                                                             */
  /* ------------------------------------------------------------------ */

  // Dec 2026 premium look — shared classes for the summary strip.
  const statCard = 'flex min-w-0 flex-col gap-2.5 rounded-[18px] border border-white/[0.06] bg-[#0f1a2b] px-5 py-[18px] shadow-[0_18px_40px_rgba(0,0,0,0.32)]'
  const statLabel = 'text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8c9ab0]'
  const statValue = 'font-display text-[30px] font-extrabold leading-none tracking-[-0.02em] tabular-nums'

  return (
    <div className="space-y-[22px]">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="font-display text-[28px] font-extrabold tracking-[-0.02em] text-white sm:text-[32px]">Leads Pipeline</h1>
          <p className="mt-1 text-sm text-[#a9b6ca]">Track enquiries from first contact to enrolment</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={importTrials}
            disabled={importing}
            className="inline-flex h-11 items-center gap-1.5 rounded-[11px] border border-white/[0.12] px-4 text-sm font-medium text-white transition-colors hover:border-[#4ecde6] disabled:opacity-50"
          >
            <IconDownload /> {importing ? 'Importing...' : 'Import Trials'}
          </button>
          <button
            onClick={() => setShowOverdueOnly(prev => !prev)}
            className={`inline-flex h-11 items-center gap-1.5 rounded-[11px] border px-4 text-sm font-medium transition-colors ${showOverdueOnly ? 'border-[#d8a95a]/50 bg-[#d8a95a]/10 text-[#e2bc7a]' : 'border-white/[0.12] text-white hover:border-[#4ecde6]'}`}
          >
            <IconCalendar /> {showOverdueOnly ? 'Show All' : 'Overdue Only'}
          </button>
          <div className="flex h-11 items-center rounded-[11px] border border-white/[0.08] bg-[#0f1a2b] p-1">
            <button
              onClick={() => setView('pipeline')}
              className={`flex h-full items-center gap-1.5 rounded-[8px] px-3 text-[13px] font-semibold transition-all ${view === 'pipeline' ? 'bg-[#1b2b44] text-white' : 'text-[#8c9ab0] hover:text-white'}`}
            >
              <IconBoard /> Board
            </button>
            <button
              onClick={() => setView('list')}
              className={`flex h-full items-center gap-1.5 rounded-[8px] px-3 text-[13px] font-semibold transition-all ${view === 'list' ? 'bg-[#1b2b44] text-white' : 'text-[#8c9ab0] hover:text-white'}`}
            >
              <IconList /> List
            </button>
          </div>
          <button
            onClick={() => setShowAddModal(true)}
            className="inline-flex h-11 items-center gap-1.5 rounded-[11px] bg-[#4ecde6] px-4 text-sm font-semibold text-[#04141a] transition hover:bg-[#7fdcee]"
          >
            <IconPlus /> Add Lead
          </button>
        </div>
      </div>

      {/* Import result banner */}
      {importResult && (
        <div className="flex items-center justify-between gap-3 rounded-[14px] border border-[#4ecde6]/25 bg-[#4ecde6]/[0.06] px-4 py-3">
          <p className="text-sm text-[#c4cfdf]">{importResult}</p>
          <button onClick={() => setImportResult(null)} className="shrink-0 text-[#8c9ab0] hover:text-white" aria-label="Close"><IconClose /></button>
        </div>
      )}

      {/* Stats Bar — the summary strip */}
      <section aria-label="Your leads at a glance" className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4" data-testid="leads-summary">
        <div className={statCard}>
          <p className={statLabel}>This Month</p>
          <p className={`${statValue} text-white`}>{stats.thisMonth}</p>
          <p className="text-[12.5px] text-[#8c9ab0]">new leads</p>
        </div>
        <div className={statCard}>
          <p className={statLabel}>Conversion</p>
          <p className={`${statValue} ${stats.conversionRate > 0 ? 'text-[#7fd4ab]' : 'text-white'}`}>{stats.conversionRate}%</p>
          <p className="text-[12.5px] text-[#8c9ab0]">
            {stats.avgDaysToConvert > 0 ? `~${stats.avgDaysToConvert} days avg` : 'first enrolments coming'}
          </p>
        </div>
        <div className={statCard}>
          <p className={statLabel}>Follow-ups</p>
          {stats.dueTodayCount === 0 && stats.overdueCount === 0 ? (
            <p className={`${statValue} text-[#8c9ab0]`}>—</p>
          ) : (
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              {stats.dueTodayCount > 0 && (
                <span className="flex items-baseline gap-1.5 text-[#e2bc7a]">
                  <span className="font-display text-[30px] font-extrabold leading-none tabular-nums">{stats.dueTodayCount}</span>
                  <span className="text-[12.5px] font-semibold">today</span>
                </span>
              )}
              {stats.overdueCount > 0 && (
                <span className="flex items-baseline gap-1.5 text-[#f3a29d]">
                  <span className="font-display text-[30px] font-extrabold leading-none tabular-nums">{stats.overdueCount}</span>
                  <span className="text-[12.5px] font-semibold">overdue</span>
                </span>
              )}
            </div>
          )}
          <p className="text-[12.5px] text-[#8c9ab0]">
            {stats.dueTodayCount === 0 && stats.overdueCount === 0 ? 'all clear' : 'need your attention'}
          </p>
        </div>
        <div className={statCard}>
          <p className={statLabel}>Top Source</p>
          {Object.entries(stats.sourceCounts).length > 0 ? (
            (() => {
              const sorted = Object.entries(stats.sourceCounts).sort((a, b) => b[1] - a[1])
              const [topSrc, topCount] = sorted[0]
              return (
                <>
                  <p className="truncate font-display text-[22px] font-extrabold leading-tight tracking-[-0.01em] text-white sm:text-[26px]">{SOURCE_LABELS[topSrc] || topSrc}</p>
                  <p className="text-[12.5px] text-[#8c9ab0]">{topCount} lead{topCount !== 1 ? 's' : ''}</p>
                </>
              )
            })()
          ) : (
            <>
              <p className={`${statValue} text-[#8c9ab0]`}>—</p>
              <p className="text-[12.5px] text-[#8c9ab0]">no leads yet</p>
            </>
          )}
        </div>
      </section>

      {/* Pipeline View */}
      {view === 'pipeline' && filteredLeads.length === 0 && (
        <div className="rounded-[18px] border border-white/[0.06] bg-[#0f1a2b] p-10 text-center shadow-[0_18px_40px_rgba(0,0,0,0.32)] sm:p-12">
          <span className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-[#4ecde6]/25 bg-[#4ecde6]/10"><svg className="h-6 w-6 text-[#4ecde6]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6}>{PALETTE_ICON_PATHS['list']}</svg></span>
          <h3 className="mb-1 font-display text-lg font-bold text-white">
            {showOverdueOnly ? 'No overdue follow-ups' : 'No leads yet'}
          </h3>
          <p className="mx-auto mb-5 max-w-sm text-sm text-[#a9b6ca]">
            {showOverdueOnly
              ? "Nothing to chase today — you're all caught up. "
              : 'Leads will appear here automatically when parents enquire via your booking page. Or add one manually.'}
          </p>
          {!showOverdueOnly && (
            <div className="flex items-center justify-center gap-2 flex-wrap">
              <button
                onClick={() => setShowAddModal(true)}
                className="inline-flex h-11 items-center rounded-[11px] bg-[#4ecde6] px-4 text-sm font-semibold text-[#04141a] transition hover:bg-[#7fdcee]"
              >
                Add your first lead
              </button>
              <button
                onClick={importTrials}
                disabled={importing}
                className="inline-flex h-11 items-center rounded-[11px] border border-white/[0.12] px-4 text-sm font-medium text-white transition-colors hover:border-[#4ecde6]"
              >
                {importing ? 'Importing...' : 'Import trial bookings'}
              </button>
            </div>
          )}
        </div>
      )}
      {view === 'pipeline' && filteredLeads.length > 0 && (
        <div className="flex gap-3 overflow-x-auto pb-4 -mx-4 px-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8 snap-x snap-mandatory scrollbar-thin scrollbar-thumb-white/10 scrollbar-track-transparent">
          {STATUSES.map(status => {
            const config = STATUS_CONFIG[status]
            const columnLeads = grouped[status]
            return (
              <div key={status} className="w-[272px] flex-shrink-0 snap-start rounded-[18px] border border-white/[0.06] bg-[#0b1524]/70 p-2.5">
                <div className="mb-2.5 flex items-center justify-between px-1.5 pt-1">
                  <span className="flex items-center gap-2 text-[13px] font-semibold text-white"><span className={`h-2 w-2 rounded-full ${config.dot}`} />{config.label}</span>
                  <span className="rounded-full bg-[#1b2b44] px-2 py-0.5 font-display text-[12px] font-bold tabular-nums text-[#c4cfdf]">{columnLeads.length}</span>
                </div>
                <div className="min-h-[200px] space-y-2">
                  {columnLeads.map(lead => {
                    const followUpDue = isFollowUpDue(lead.follow_up_date)
                    const overdue = isOverdue(lead.follow_up_date)
                    const borderClass = followUpDue
                      ? overdue ? 'border-[#ef8a84]/50' : 'border-[#d8a95a]/50'
                      : 'border-white/[0.06]'
                    return (
                    <div key={lead.id} className="relative">
                      {/* Checkbox */}
                      <div
                        onClick={(e) => { e.stopPropagation(); toggleLeadSelection(lead.id) }}
                        className={`absolute top-3 left-3 z-10 w-4 h-4 rounded border flex items-center justify-center cursor-pointer text-[#04141a] transition-colors ${selectedLeads.has(lead.id) ? 'bg-[#4ecde6] border-[#4ecde6]' : 'border-[#3a4c68] bg-transparent hover:border-[#4ecde6]/60'}`}
                      >
                        {selectedLeads.has(lead.id) && <IconCheck />}
                      </div>
                      <button
                        onClick={() => setDetailLead(lead)}
                        className={`group w-full rounded-[14px] border ${borderClass} bg-[#0f1a2b] p-3 pl-9 text-left shadow-[0_10px_24px_rgba(0,0,0,0.25)] transition-all hover:border-[#4ecde6]/30`}
                      >
                        <div className="mb-1.5 flex items-start justify-between">
                          <p className="truncate text-[14px] font-semibold text-white">
                            {lead.first_name} {lead.last_name || ''}
                          </p>
                          <div className="flex items-center gap-1 flex-shrink-0 ml-2">
                            {lead.email && (
                              <a
                                href={`mailto:${lead.email}?subject=${encodeURIComponent(`Following up from ${orgName || 'us'}`)}`}
                                onClick={(e) => e.stopPropagation()}
                                className="p-0.5 text-[#8c9ab0] transition-colors hover:text-[#4ecde6]"
                                title="Send email"
                              >
                                <IconEmail />
                              </a>
                            )}
                            <span className="rounded-md bg-[#1b2b44] px-1.5 py-0.5 text-[10.5px] font-semibold text-[#c4cfdf]">
                              {SOURCE_LABELS[lead.source] || lead.source}
                            </span>
                          </div>
                        </div>
                        {lead.child_name && (
                          <p className="mb-1 text-[12.5px] text-[#a9b6ca]">
                            Child: {lead.child_name}{lead.child_age ? ` (${lead.child_age})` : ''}
                          </p>
                        )}
                        {lead.interested_in && (
                          <p className="mb-1.5 truncate text-[12.5px] text-[#8c9ab0]">{lead.interested_in}</p>
                        )}
                        {followUpDue && (
                          <p className={`mb-1 text-[11.5px] font-semibold ${overdue ? 'text-[#f3a29d]' : 'text-[#e2bc7a]'}`}>
                            {overdue ? 'Overdue' : 'Due today'}: {formatDate(lead.follow_up_date)}
                          </p>
                        )}
                        <div className="flex items-center justify-between text-[11.5px] text-[#8c9ab0]">
                          <span>{daysSince(lead.created_at)}d ago</span>
                          {memberName(lead.assigned_to) && (
                            <span className="flex items-center gap-1 text-[#a9b6ca]">
                              <IconUser /> {memberName(lead.assigned_to)?.split(' ')[0]}
                            </span>
                          )}
                        </div>
                        {/* Quick move buttons */}
                        <div className="flex gap-1 mt-2 hover-only">
                          {STATUSES.indexOf(status) > 0 && (
                            <button
                              onClick={(e) => { e.stopPropagation(); moveStatus(lead, 'backward') }}
                              className="flex flex-1 items-center justify-center gap-1 rounded-[8px] bg-[#142236] py-1.5 text-[11.5px] font-medium text-[#c4cfdf] transition-colors hover:bg-[#1b2b44] hover:text-white"
                            >
                              <IconChevronLeft /> Back
                            </button>
                          )}
                          {STATUSES.indexOf(status) < STATUSES.length - 1 && (
                            <button
                              onClick={(e) => { e.stopPropagation(); moveStatus(lead, 'forward') }}
                              className="flex flex-1 items-center justify-center gap-1 rounded-[8px] bg-[#142236] py-1.5 text-[11.5px] font-medium text-[#c4cfdf] transition-colors hover:bg-[#1b2b44] hover:text-white"
                            >
                              Next <IconChevronRight />
                            </button>
                          )}
                        </div>
                      </button>
                    </div>
                    )
                  })}
                  {columnLeads.length === 0 && (
                    <div className="flex h-[140px] items-center justify-center rounded-[14px] border border-dashed border-white/[0.08] text-[12px] text-[#7d8ba3]">
                      Empty
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* List View */}
      {view === 'list' && (
        <div className="overflow-hidden rounded-[18px] border border-white/[0.06] bg-[#0f1a2b] shadow-[0_18px_40px_rgba(0,0,0,0.32)]">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead>
                <tr className="border-b border-white/[0.06] text-[10px] uppercase tracking-[0.08em] text-[#8c9ab0]">
                  <th className="w-10 px-4 py-3"><span className="sr-only">Select</span></th>
                  <th className="text-left px-4 py-3 font-semibold">Name</th>
                  <th className="text-left px-4 py-3 font-semibold">Child</th>
                  <th className="text-left px-4 py-3 font-semibold">Source</th>
                  <th className="text-left px-4 py-3 font-semibold">Status</th>
                  <th className="text-left px-4 py-3 font-semibold">Assigned To</th>
                  <th className="text-left px-4 py-3 font-semibold">Follow-up</th>
                  <th className="text-left px-4 py-3 font-semibold">Created</th>
                </tr>
              </thead>
              <tbody>
                {filteredLeads.map(lead => {
                  const config = STATUS_CONFIG[lead.status as Status] || STATUS_CONFIG.new
                  const followUpDue = isFollowUpDue(lead.follow_up_date)
                  const overdue = isOverdue(lead.follow_up_date)
                  return (
                    <tr
                      key={lead.id}
                      onClick={() => setDetailLead(lead)}
                      className={`border-b last:border-b-0 hover:bg-white/[0.02] cursor-pointer transition-colors ${followUpDue ? (overdue ? 'border-[#ef8a84]/20 bg-[#ef8a84]/[0.04]' : 'border-[#d8a95a]/20 bg-[#d8a95a]/[0.04]') : 'border-white/[0.05]'}`}
                    >
                      <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                        <div
                          onClick={() => toggleLeadSelection(lead.id)}
                          className={`w-4 h-4 rounded border flex items-center justify-center cursor-pointer text-[#04141a] transition-colors ${selectedLeads.has(lead.id) ? 'bg-[#4ecde6] border-[#4ecde6]' : 'border-[#3a4c68] bg-transparent hover:border-[#4ecde6]/60'}`}
                        >
                          {selectedLeads.has(lead.id) && <IconCheck />}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-medium text-white">
                        <div className="flex items-center gap-2">
                          {lead.first_name} {lead.last_name || ''}
                          {lead.email && (
                            <a
                              href={`mailto:${lead.email}?subject=${encodeURIComponent(`Following up from ${orgName || 'us'}`)}`}
                              onClick={(e) => e.stopPropagation()}
                              className="text-[#8c9ab0] transition-colors hover:text-[#4ecde6]"
                              title="Send email"
                            >
                              <IconEmail />
                            </a>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-[#c4cfdf]">
                        {lead.child_name || '-'}{lead.child_age ? ` (${lead.child_age})` : ''}
                      </td>
                      <td className="px-4 py-3">
                        <span className="rounded-md bg-[#1b2b44] px-2 py-0.5 text-[11.5px] font-semibold text-[#c4cfdf]">
                          {SOURCE_LABELS[lead.source] || lead.source}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <select
                          value={lead.status}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => updateLead(lead.id, { status: e.target.value })}
                          className={`text-xs font-semibold px-2 py-1 rounded-lg border ${config.border} ${config.bg} ${config.color} cursor-pointer focus:outline-none focus:ring-1 focus:ring-[#4ecde6]/50`}
                        >
                          {STATUSES.map(s => (
                            <option key={s} value={s} className="bg-[#142236] text-white">{STATUS_CONFIG[s].label}</option>
                          ))}
                        </select>
                      </td>
                      <td className="px-4 py-3 text-[13px] text-[#a9b6ca]">
                        {memberName(lead.assigned_to) || '-'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-[13px] text-[#a9b6ca]">
                        {lead.follow_up_date ? (
                          <span className={new Date(lead.follow_up_date) < new Date() ? 'font-semibold text-[#f3a29d]' : ''}>
                            {formatDate(lead.follow_up_date)}
                          </span>
                        ) : '-'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-[13px] text-[#8c9ab0]">{formatDate(lead.created_at)}</td>
                    </tr>
                  )
                })}
                {filteredLeads.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-4 py-12 text-center text-[#8c9ab0]">
                      {showOverdueOnly ? 'No overdue follow-ups.' : 'No leads yet. Click "Add Lead" to get started.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add Lead Modal */}
      {showAddModal && (
        <AddLeadModal
          onClose={() => setShowAddModal(false)}
          onSave={addLead}
          trainingGroups={trainingGroups}
          saving={saving}
        />
      )}

      {/* Bulk Action Bar */}
      {selectedLeads.size > 0 && (
        <div className="fixed bottom-20 left-4 right-20 z-40 flex flex-wrap items-center gap-2.5 rounded-[18px] border border-[#243652] bg-gradient-to-b from-[#132238] to-[#0d1726] px-4 py-3 shadow-[0_18px_50px_-12px_rgba(0,0,0,0.9)] sm:right-auto sm:left-1/2 sm:-translate-x-1/2 sm:gap-4 sm:px-6 lg:bottom-6">
          <span className="text-sm font-semibold text-white">{selectedLeads.size} selected</span>
          <select
            value={bulkStatus}
            onChange={e => setBulkStatus(e.target.value)}
            className="h-9 rounded-[9px] border border-white/[0.12] bg-[#142236] px-3 text-sm text-white focus:outline-none focus:border-[#4ecde6]/50"
          >
            <option value="" className="bg-[#142236]">Move to...</option>
            {STATUSES.map(s => (
              <option key={s} value={s} className="bg-[#142236]">{STATUS_CONFIG[s].label}</option>
            ))}
          </select>
          <button
            onClick={() => bulkUpdateStatus(bulkStatus)}
            disabled={!bulkStatus || saving}
            className="inline-flex h-9 items-center rounded-[9px] bg-[#4ecde6] px-4 text-sm font-semibold text-[#04141a] transition hover:bg-[#7fdcee] disabled:opacity-50"
          >
            Apply
          </button>
          <button
            onClick={() => { setSelectedLeads(new Set()); setBulkStatus('') }}
            className="text-sm text-[#a9b6ca] transition-colors hover:text-white"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Lead Detail Panel */}
      {detailLead && (
        <LeadDetailPanel
          lead={detailLead}
          onClose={() => setDetailLead(null)}
          onUpdate={updateLead}
          onMove={moveStatus}
          teamMembers={teamMembers}
          trainingGroups={trainingGroups}
          saving={saving}
        />
      )}

      {/* Floating Quick-Add button (mobile-first, always visible) */}
      <button
        type="button"
        onClick={() => setShowQuickAdd(true)}
        className="fixed bottom-20 lg:bottom-6 right-4 z-40 w-14 h-14 rounded-full bg-[#4ecde6] text-[#04141a] shadow-xl shadow-[#4ecde6]/25 flex items-center justify-center hover:scale-110 active:scale-95 transition-transform"
        title="Quick add a lead"
        aria-label="Quick add a lead"
      >
        <svg className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
        </svg>
      </button>

      {/* Quick-Add modal: just Name + Phone */}
      {showQuickAdd && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => !saving && setShowQuickAdd(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl border border-[#243652] bg-gradient-to-b from-[#132238] to-[#0d1726] p-6 shadow-[0_18px_50px_-12px_rgba(0,0,0,0.9)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between mb-4">
              <div>
                <h2 className="font-display text-lg font-bold text-white">Quick add lead</h2>
                <p className="mt-1 text-[12.5px] text-[#a9b6ca]">
                  Capture the basics in 10 seconds. Fill in details later.
                </p>
              </div>
              <button
                type="button"
                onClick={() => !saving && setShowQuickAdd(false)}
                className="text-[#8c9ab0] hover:text-white"
                aria-label="Close"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <form onSubmit={quickAddLead} className="space-y-3">
              <div>
                <label className="mb-1 block text-[12px] font-semibold text-[#a9b6ca]">Name *</label>
                <input
                  type="text"
                  value={quickName}
                  onChange={(e) => setQuickName(e.target.value)}
                  autoFocus
                  required
                  inputMode="text"
                  autoCapitalize="words"
                  className="w-full rounded-[11px] border border-white/[0.10] bg-[#0b1524] px-4 py-3 text-base text-white placeholder:text-white/35 focus:outline-none focus:border-[#4ecde6]/60"
                  placeholder="Jane Smith"
                />
              </div>
              <div>
                <label className="mb-1 block text-[12px] font-semibold text-[#a9b6ca]">Phone</label>
                <input
                  type="tel"
                  value={quickPhone}
                  onChange={(e) => setQuickPhone(e.target.value)}
                  inputMode="tel"
                  className="w-full rounded-[11px] border border-white/[0.10] bg-[#0b1524] px-4 py-3 text-base text-white placeholder:text-white/35 focus:outline-none focus:border-[#4ecde6]/60"
                  placeholder="07..."
                />
              </div>
              <button
                type="submit"
                disabled={saving || !quickName.trim()}
                className="h-11 w-full rounded-[11px] bg-[#4ecde6] text-sm font-semibold text-[#04141a] transition hover:bg-[#7fdcee] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving ? 'Adding…' : 'Add lead'}
              </button>
              <p className="text-center text-[11px] text-[#8c9ab0]">
                Added as &ldquo;new&rdquo; from manual source. Edit later to add more.
              </p>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/*  Add Lead Modal                                                     */
/* ------------------------------------------------------------------ */

function AddLeadModal({
  onClose, onSave, trainingGroups, saving,
}: {
  onClose: () => void
  onSave: (data: Partial<Lead>) => void
  trainingGroups: TrainingGroup[]
  saving: boolean
}) {
  const [form, setForm] = useState({
    first_name: '', last_name: '', email: '', phone: '',
    child_name: '', child_age: '', interested_in: '', source: 'manual', notes: '',
  })

  const set = (key: string, val: string) => setForm(prev => ({ ...prev, [key]: val }))

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!form.first_name.trim()) return
    onSave({
      first_name: form.first_name.trim(),
      last_name: form.last_name.trim() || null,
      email: form.email.trim() || null,
      phone: form.phone.trim() || null,
      child_name: form.child_name.trim() || null,
      child_age: form.child_age ? parseInt(form.child_age) : null,
      interested_in: form.interested_in || null,
      source: form.source,
      notes: form.notes.trim() || null,
      status: 'new',
    } as Partial<Lead>)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-[#243652] bg-gradient-to-b from-[#132238] to-[#0d1726] shadow-[0_18px_50px_-12px_rgba(0,0,0,0.9)]">
        <div className="flex items-center justify-between border-b border-white/[0.06] px-6 py-4">
          <h2 className="font-display text-lg font-bold">Add New Lead</h2>
          <button onClick={onClose} className="text-[#8c9ab0] transition-colors hover:text-white" aria-label="Close"><IconClose /></button>
        </div>
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[12px] font-semibold text-[#a9b6ca]">First Name *</label>
              <input
                value={form.first_name} onChange={e => set('first_name', e.target.value)}
                className="w-full rounded-[10px] border border-white/[0.10] bg-[#0b1524] px-3 py-2.5 text-sm text-white transition-colors focus:outline-none focus:border-[#4ecde6]/60"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-[12px] font-semibold text-[#a9b6ca]">Last Name</label>
              <input
                value={form.last_name} onChange={e => set('last_name', e.target.value)}
                className="w-full rounded-[10px] border border-white/[0.10] bg-[#0b1524] px-3 py-2.5 text-sm text-white transition-colors focus:outline-none focus:border-[#4ecde6]/60"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[12px] font-semibold text-[#a9b6ca]">Email</label>
              <input
                type="email" value={form.email} onChange={e => set('email', e.target.value)}
                className="w-full rounded-[10px] border border-white/[0.10] bg-[#0b1524] px-3 py-2.5 text-sm text-white transition-colors focus:outline-none focus:border-[#4ecde6]/60"
              />
            </div>
            <div>
              <label className="mb-1 block text-[12px] font-semibold text-[#a9b6ca]">Phone</label>
              <input
                value={form.phone} onChange={e => set('phone', e.target.value)}
                className="w-full rounded-[10px] border border-white/[0.10] bg-[#0b1524] px-3 py-2.5 text-sm text-white transition-colors focus:outline-none focus:border-[#4ecde6]/60"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[12px] font-semibold text-[#a9b6ca]">Child Name</label>
              <input
                value={form.child_name} onChange={e => set('child_name', e.target.value)}
                className="w-full rounded-[10px] border border-white/[0.10] bg-[#0b1524] px-3 py-2.5 text-sm text-white transition-colors focus:outline-none focus:border-[#4ecde6]/60"
              />
            </div>
            <div>
              <label className="mb-1 block text-[12px] font-semibold text-[#a9b6ca]">Child Age</label>
              <input
                type="number" min="3" max="18" value={form.child_age} onChange={e => set('child_age', e.target.value)}
                className="w-full rounded-[10px] border border-white/[0.10] bg-[#0b1524] px-3 py-2.5 text-sm text-white transition-colors focus:outline-none focus:border-[#4ecde6]/60"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-[12px] font-semibold text-[#a9b6ca]">Interested In</label>
            <select
              value={form.interested_in} onChange={e => set('interested_in', e.target.value)}
              className="w-full rounded-[10px] border border-white/[0.10] bg-[#0b1524] px-3 py-2.5 text-sm text-white transition-colors focus:outline-none focus:border-[#4ecde6]/60"
            >
              <option value="" className="bg-[#142236] text-white">Select a group...</option>
              {trainingGroups.map(g => <option key={g.id} value={g.name} className="bg-[#142236] text-white">{g.name}</option>)}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[12px] font-semibold text-[#a9b6ca]">Source</label>
            <select
              value={form.source} onChange={e => set('source', e.target.value)}
              className="w-full rounded-[10px] border border-white/[0.10] bg-[#0b1524] px-3 py-2.5 text-sm text-white transition-colors focus:outline-none focus:border-[#4ecde6]/60"
            >
              {SOURCES.map(s => <option key={s} value={s} className="bg-[#142236] text-white">{SOURCE_LABELS[s]}</option>)}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[12px] font-semibold text-[#a9b6ca]">Notes</label>
            <textarea
              value={form.notes} onChange={e => set('notes', e.target.value)} rows={3}
              className="w-full rounded-[10px] border border-white/[0.10] bg-[#0b1524] px-3 py-2.5 text-sm text-white transition-colors focus:outline-none focus:border-[#4ecde6]/60 resize-none"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={onClose} className="inline-flex h-11 items-center rounded-[11px] border border-white/[0.12] px-4 text-sm font-medium text-white transition-colors hover:border-[#4ecde6]">
              Cancel
            </button>
            <button type="submit" disabled={saving || !form.first_name.trim()} className="inline-flex h-11 items-center rounded-[11px] bg-[#4ecde6] px-4 text-sm font-semibold text-[#04141a] transition hover:bg-[#7fdcee] disabled:opacity-50">
              {saving ? 'Saving...' : 'Add Lead'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/*  Lead Detail Panel (slide-over)                                     */
/* ------------------------------------------------------------------ */

function LeadDetailPanel({
  lead, onClose, onUpdate, onMove, teamMembers, trainingGroups, saving,
}: {
  lead: Lead
  onClose: () => void
  onUpdate: (id: string, updates: Partial<Lead>) => Promise<void>
  onMove: (lead: Lead, dir: 'forward' | 'backward') => Promise<void>
  teamMembers: TeamMember[]
  trainingGroups: TrainingGroup[]
  saving: boolean
}) {
  const [editNotes, setEditNotes] = useState('')
  const [showLostModal, setShowLostModal] = useState(false)
  const [lostReason, setLostReason] = useState('')

  const config = STATUS_CONFIG[lead.status as Status] || STATUS_CONFIG.new
  const statusIdx = STATUSES.indexOf(lead.status as Status)

  async function appendNote() {
    if (!editNotes.trim()) return
    const timestamp = new Date().toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
    const newNote = `[${timestamp}] ${editNotes.trim()}`
    const combined = lead.notes ? `${lead.notes}\n${newNote}` : newNote
    await onUpdate(lead.id, { notes: combined })
    setEditNotes('')
  }

  async function markAsLost() {
    await onUpdate(lead.id, { status: 'lost', lost_reason: lostReason })
    setShowLostModal(false)
  }

  async function convertToTrial() {
    const supabase = createClient()
    await supabase.from('trial_bookings').insert({
      organisation_id: lead.organisation_id,
      parent_name: `${lead.first_name} ${lead.last_name || ''}`.trim(),
      parent_email: lead.email || '',
      parent_phone: lead.phone || '',
      child_name: lead.child_name || '',
      child_age: lead.child_age,
      notes: `Converted from lead. ${lead.notes || ''}`.trim(),
      status: 'pending',
    })
    await onUpdate(lead.id, { status: 'trial_booked' })
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative h-full w-full max-w-md overflow-y-auto border-l border-[#243652] bg-[#0d1726] animate-slide-in">
        {/* Header */}
        <div className="sticky top-0 z-10 border-b border-white/[0.06] bg-gradient-to-b from-[#132238] to-[#0f1b2e] px-6 py-4">
          <div className="flex items-center justify-between mb-2">
            <h2 className="font-display text-xl font-bold">{lead.first_name} {lead.last_name || ''}</h2>
            <button onClick={onClose} className="text-[#8c9ab0] transition-colors hover:text-white" aria-label="Close"><IconClose /></button>
          </div>
          <div className="flex items-center gap-2">
            <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${config.border} ${config.bg} ${config.color}`}><span className={`h-1.5 w-1.5 rounded-full ${config.dot}`} />{config.label}</span>
            <span className="text-xs text-[#8c9ab0]">{daysSince(lead.created_at)} days ago</span>
          </div>
          {/* Pipeline navigation */}
          <div className="flex gap-2 mt-3">
            {statusIdx > 0 && (
              <button
                onClick={() => onMove(lead, 'backward')}
                disabled={saving}
                className="flex h-10 flex-1 items-center justify-center gap-1 rounded-[10px] border border-white/[0.12] text-[13px] font-medium text-white transition-colors hover:border-[#4ecde6] disabled:opacity-50"
              >
                <IconChevronLeft /> {STATUS_CONFIG[STATUSES[statusIdx - 1]]?.label}
              </button>
            )}
            {statusIdx < STATUSES.length - 1 && (
              <button
                onClick={() => onMove(lead, 'forward')}
                disabled={saving}
                className="flex h-10 flex-1 items-center justify-center gap-1 rounded-[10px] border border-white/[0.12] text-[13px] font-medium text-white transition-colors hover:border-[#4ecde6] disabled:opacity-50"
              >
                {STATUS_CONFIG[STATUSES[statusIdx + 1]]?.label} <IconChevronRight />
              </button>
            )}
          </div>
        </div>

        <div className="px-6 py-4 space-y-5">
          {/* Contact Info */}
          <section>
            <h3 className="mb-3 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8c9ab0]">Contact</h3>
            <div className="space-y-2">
              {lead.email && (
                <p className="text-sm text-[#e3e9f2]">
                  <span className="inline-block w-16 text-[#8c9ab0]">Email</span> {lead.email}
                </p>
              )}
              {lead.phone && (
                <p className="text-sm text-[#e3e9f2]">
                  <span className="inline-block w-16 text-[#8c9ab0]">Phone</span> {lead.phone}
                </p>
              )}
              <p className="text-sm text-[#e3e9f2]">
                <span className="inline-block w-16 text-[#8c9ab0]">Source</span> {SOURCE_LABELS[lead.source] || lead.source}
              </p>
            </div>
            {lead.source === 'abandoned_checkout' && lead.email && <FinishBookingButton leadId={lead.id} />}
          </section>

          {/* Child Info */}
          {(lead.child_name || lead.child_age) && (
            <section>
              <h3 className="mb-3 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8c9ab0]">Child</h3>
              <div className="space-y-2">
                {lead.child_name && <p className="text-sm text-[#e3e9f2]">{lead.child_name}{lead.child_age ? ` (age ${lead.child_age})` : ''}</p>}
                {lead.interested_in && <p className="text-sm text-[#a9b6ca]">Interested in: {lead.interested_in}</p>}
              </div>
            </section>
          )}

          {/* Interested In */}
          <section>
            <h3 className="mb-3 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8c9ab0]">Interested In</h3>
            <select
              value={lead.interested_in || ''}
              onChange={e => onUpdate(lead.id, { interested_in: e.target.value || null })}
              className="w-full rounded-[10px] border border-white/[0.10] bg-[#0b1524] px-3 py-2.5 text-sm text-white transition-colors focus:outline-none focus:border-[#4ecde6]/60"
            >
              <option value="" className="bg-[#142236] text-white">None selected</option>
              {trainingGroups.map(g => <option key={g.id} value={g.name} className="bg-[#142236] text-white">{g.name}</option>)}
            </select>
          </section>

          {/* Assign To */}
          <section>
            <h3 className="mb-3 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8c9ab0]">Assigned To</h3>
            <select
              value={lead.assigned_to || ''}
              onChange={e => onUpdate(lead.id, { assigned_to: e.target.value || null })}
              className="w-full rounded-[10px] border border-white/[0.10] bg-[#0b1524] px-3 py-2.5 text-sm text-white transition-colors focus:outline-none focus:border-[#4ecde6]/60"
            >
              <option value="" className="bg-[#142236] text-white">Unassigned</option>
              {teamMembers.map(m => <option key={m.id} value={m.id} className="bg-[#142236] text-white">{m.full_name}</option>)}
            </select>
          </section>

          {/* Follow-up Date */}
          <section>
            <h3 className="mb-3 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8c9ab0]">
              <IconCalendar /> Follow-up Date
            </h3>
            <input
              type="date"
              value={lead.follow_up_date || ''}
              onChange={e => onUpdate(lead.id, { follow_up_date: e.target.value || null })}
              className="w-full rounded-[10px] border border-white/[0.10] bg-[#0b1524] px-3 py-2.5 text-sm text-white transition-colors focus:outline-none focus:border-[#4ecde6]/60 [color-scheme:dark]"
            />
          </section>

          {/* Notes */}
          <section>
            <h3 className="mb-3 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8c9ab0]">Notes</h3>
            {lead.notes && (
              <div className="mb-3 max-h-40 overflow-y-auto whitespace-pre-wrap rounded-[12px] border border-white/[0.08] bg-[#0b1524] p-3 text-[12.5px] leading-relaxed text-[#c4cfdf]">
                {lead.notes}
              </div>
            )}
            <div className="flex gap-2">
              <input
                value={editNotes}
                onChange={e => setEditNotes(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && appendNote()}
                placeholder="Add a note..."
                className="min-w-0 flex-1 rounded-[10px] border border-white/[0.10] bg-[#0b1524] px-3 py-2.5 text-sm text-white placeholder:text-white/35 transition-colors focus:outline-none focus:border-[#4ecde6]/60"
              />
              <button
                onClick={appendNote}
                disabled={!editNotes.trim()}
                className="inline-flex items-center rounded-[10px] border border-white/[0.12] px-3 text-[13px] font-medium text-white transition-colors hover:border-[#4ecde6] disabled:opacity-40"
              >
                Add
              </button>
            </div>
          </section>

          {/* Lost reason display */}
          {lead.status === 'lost' && lead.lost_reason && (
            <section>
              <h3 className="mb-2 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#f3a29d]/80">Lost Reason</h3>
              <p className="text-sm text-[#f3a29d]">{lead.lost_reason}</p>
            </section>
          )}

          {/* Action buttons */}
          <section className="space-y-2 pt-2">
            {lead.status !== 'trial_booked' && lead.status !== 'trial_attended' && lead.status !== 'enrolled' && lead.status !== 'lost' && (
              <button
                onClick={convertToTrial}
                disabled={saving}
                className="h-11 w-full rounded-[11px] bg-[#4ecde6] px-4 text-sm font-semibold text-[#04141a] transition hover:bg-[#7fdcee] disabled:opacity-50"
              >
                Convert to Trial Booking
              </button>
            )}
            {lead.status !== 'lost' && (
              <button
                onClick={() => setShowLostModal(true)}
                className="h-11 w-full rounded-[11px] border border-white/[0.12] px-4 text-sm font-medium text-[#f3a29d] transition-colors hover:border-[#ef8a84]/60"
              >
                Mark as Lost
              </button>
            )}
          </section>
        </div>

        {/* Lost Reason Modal */}
        {showLostModal && (
          <div className="absolute inset-0 z-20 flex items-center justify-center p-6">
            <div className="absolute inset-0 bg-black/40" onClick={() => setShowLostModal(false)} />
            <div className="relative w-full max-w-sm rounded-3xl border border-[#243652] bg-gradient-to-b from-[#132238] to-[#0d1726] p-6 shadow-[0_18px_50px_-12px_rgba(0,0,0,0.9)]">
              <h3 className="mb-4 font-display text-base font-bold">Why was this lead lost?</h3>
              <div className="space-y-2 mb-4">
                {LOST_REASONS.map(reason => (
                  <button
                    key={reason}
                    onClick={() => setLostReason(reason)}
                    className={`w-full text-left px-3 py-2 rounded-lg text-sm transition-colors border ${
                      lostReason === reason
                        ? 'border-[#ef8a84]/50 bg-[#ef8a84]/10 text-[#f3a29d]'
                        : 'border-white/[0.08] bg-[#0b1524] text-[#c4cfdf] hover:text-white hover:border-white/[0.16]'
                    }`}
                  >
                    {reason}
                  </button>
                ))}
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => setShowLostModal(false)}
                  className="h-11 flex-1 rounded-[11px] border border-white/[0.12] px-4 text-sm font-medium text-white transition-colors hover:border-[#4ecde6]"
                >
                  Cancel
                </button>
                <button
                  onClick={markAsLost}
                  disabled={!lostReason || saving}
                  className="h-11 flex-1 rounded-[11px] bg-[#ef8a84] px-4 text-sm font-semibold text-[#1a0505] transition hover:brightness-105 disabled:opacity-50"
                >
                  Confirm
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      <style jsx>{`
        @keyframes slideIn {
          from { transform: translateX(100%); }
          to { transform: translateX(0); }
        }
        .animate-slide-in {
          animation: slideIn 0.2s ease-out;
        }
      `}</style>
    </div>
  )
}

/** A family who started paying and walked away: email them the booking page to finish (John, 2 Nov 2026). */
function FinishBookingButton({ leadId }: { leadId: string }) {
  const router = useRouter()
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle')
  const [error, setError] = useState('')
  async function send() {
    setState('sending'); setError('')
    const res = await fetch(`/api/admin/leads/${leadId}/finish-link`, { method: 'POST' }).catch(() => null)
    const data = res ? await res.json().catch(() => ({})) : {}
    if (!res?.ok) { setError(data.error || 'Could not send. Please try again.'); setState('idle'); return }
    setState('sent'); router.refresh()
  }
  return (
    <div className="mt-3">
      <button type="button" onClick={send} disabled={state !== 'idle'} data-testid="lead-finish-booking"
        className="inline-flex h-10 items-center rounded-[10px] bg-[#e0736d] px-3.5 text-sm font-semibold text-[#1a0505] hover:brightness-105 disabled:opacity-60">
        {state === 'sending' ? 'Sending…' : state === 'sent' ? 'Link sent' : 'Send link to finish booking'}
      </button>
      {error && <p className="mt-1 text-xs text-[#e0736d]">{error}</p>}
    </div>
  )
}
