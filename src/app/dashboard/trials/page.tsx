import { TRIAL_JOIN_SENT_ACTION } from '@/lib/trial-join'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import Link from 'next/link'
import { paidTrialPence } from '@/lib/trial-booking'
import TrialManager from './TrialManager'
// Phase 2.7 placement fix — promote ConversionMetrics from /funnel up to
// /dashboard/trials so the conversion numbers live in exactly one place,
// alongside the trial list academy owners already use. The /funnel
// sub-page keeps the deeper FunnelDashboard visualization.
import ConversionMetrics from './funnel/ConversionMetrics'
import { loadTrialConversionData } from '@/lib/trial-conversion-loader'
import { loadTrialFollowUpRows } from '@/lib/trial-followups-loader'

export default async function TrialsPage() {
  const supabase = await createClient()
  const { data: role } = await supabase.rpc('get_my_role')
  if (!role || !['admin', 'coach'].includes(role)) redirect('/dashboard')

  const { data: orgId } = await supabase.rpc('get_my_org')

  // Sprint 6 — fetch academy name for WhatsApp template personalisation.
  // Trial Conversion 1A — Phase 4: also pull slug for "Copy Signup Link".
  const { data: orgRow } = await supabase
    .from('organisations')
    .select('name, slug')
    .eq('id', orgId)
    .single()
  const academyName = (orgRow?.name as string | undefined) || 'the academy'
  const academySlug = (orgRow?.slug as string | undefined) || ''

  // Phase 2.7 placement fix — load the existing trial-bookings list plus the
  // conversion metrics + Pending Follow-Up cohort in parallel. Both
  // ancillary loaders swallow their own errors (return zeroed counts /
  // empty array) so a Postgrest hiccup never blocks the trial list.
  const [{ data: trials }, conversion, followUpRows] = await Promise.all([
    supabase
      .from('trial_bookings')
      .select('*, group:training_groups(name)')
      .eq('organisation_id', orgId)
      .order('created_at', { ascending: false }),
    loadTrialConversionData(supabase, orgId).catch(() => ({
      counts: { booked: 0, attended: 0, converted: 0, lost: 0, pending: 0 },
      daysToConvertSamples: [],
    })),
    loadTrialFollowUpRows(supabase, orgId).catch(() => []),
  ])

  const allTrials = trials || []
  // Classes a trial can be moved to (Move on each trial).
  const { data: classRows } = await supabase.from('training_groups').select('id, name, day_of_week, time_slot, class_type, term:terms(start_date)').eq('organisation_id', orgId).order('name')
  const moveClasses = ((classRows || []) as unknown as { id: string; name: string; day_of_week: string | null; time_slot: string | null; class_type: string | null; term: { start_date: string | null } | null }[])
    .filter((c) => c.class_type !== '1-2-1').map((c) => ({ id: c.id, name: c.name, dayOfWeek: c.day_of_week, timeSlot: c.time_slot, termStart: c.term?.start_date ?? null }))
  // When each family was last emailed their joining link ("Link sent 13 Oct" on the row).
  const { data: joinSends } = await supabase.from('audit_log').select('entity_id, created_at').eq('organisation_id', orgId).eq('action', TRIAL_JOIN_SENT_ACTION).order('created_at', { ascending: true })
  const joinSentAt = new Map<string, string>((joinSends || []).map((r) => [r.entity_id as string, r.created_at as string]))
  // Dec 2026 premium look — the funnel card across the top. Every number is counted from
  // the trials already loaded above; nothing new is fetched.
  const pct = (n: number, of: number) => (of > 0 ? Math.round((n / of) * 100) : 0)
  const total = allTrials.length
  const paidCount = allTrials.filter(t => paidTrialPence(t.notes) != null).length
  const pending = allTrials.filter(t => t.status === 'pending' && !t.converted).length
  const confirmed = allTrials.filter(t => t.status === 'confirmed' && !t.converted).length
  const attended = allTrials.filter(t => t.status === 'attended').length
  const joined = allTrials.filter(t => t.converted).length
  const joinedOfCame = allTrials.filter(t => t.status === 'attended' && t.converted).length
  const funnel: { label: string; value: number; bar: number; note: string; tone: string; barTone: string }[] = [
    { label: 'Booked a trial', value: total, bar: total > 0 ? 100 : 0, note: `${total - paidCount} free · ${paidCount} paid`, tone: 'text-white', barTone: 'bg-[#4ecde6]' },
    { label: 'Came along', value: attended, bar: pct(attended, total), note: `${pct(attended, total)}% of bookings`, tone: 'text-white', barTone: 'bg-[#4ecde6]' },
    { label: 'Joined', value: joined, bar: pct(joined, total), note: attended > 0 ? `${pct(joinedOfCame, attended)}% of those who came` : 'No one has come along yet', tone: 'text-[#7fd4ab]', barTone: 'bg-[#7fd4ab]' },
    { label: 'Waiting to confirm', value: pending, bar: pct(pending, total), note: `${confirmed} confirmed and coming`, tone: pending > 0 ? 'text-[#e2bc7a]' : 'text-white', barTone: 'bg-[#d8a95a]' },
  ]

  return (
    <div className="bg-[#080e18] -m-6 lg:-m-8 p-4 sm:p-6 lg:p-8 min-h-screen text-white space-y-[22px]">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[28px] font-extrabold tracking-[-0.02em] text-white sm:text-[32px]">Trials</h1>
          <p className="mt-1 text-sm text-[#a9b6ca]">Free and paid trials booked by new families</p>
        </div>
        <Link
          href="/dashboard/trials/funnel"
          className="inline-flex h-[42px] items-center gap-2 rounded-[11px] bg-[#4ecde6] px-[18px] text-sm font-semibold text-[#04141a] transition-colors hover:bg-[#8fe3f2]"
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M3 5h18l-7 8v6l-4-2v-4z" /></svg>
          Trial funnel
        </Link>
      </div>

      {/* The funnel: booked, came, joined, still to confirm. Replaces the old row of five tiles. */}
      <section aria-label="Your trials at a glance" className="grid grid-cols-2 rounded-[20px] border border-white/[0.06] bg-[#0f1a2b] px-0 py-2 shadow-[0_18px_40px_rgba(0,0,0,0.32)] lg:grid-cols-4 lg:px-7 lg:py-6" data-testid="trial-funnel">
        {funnel.map((f, i) => (
          <div
            key={f.label}
            className={`flex min-w-0 flex-col gap-2.5 px-4 py-4 lg:px-6 lg:py-0 ${i % 2 === 1 ? 'border-l border-white/[0.06]' : ''} ${i >= 2 ? 'border-t border-white/[0.06] lg:border-t-0' : ''} ${i === 2 ? 'lg:border-l' : ''} ${i === 0 ? 'lg:pl-0' : ''}`}
          >
            <span className="text-[13px] font-medium text-[#a9b6ca]">{f.label}</span>
            <span className={`font-display text-[28px] font-extrabold leading-none tracking-[-0.02em] tabular-nums sm:text-[34px] ${f.tone}`}>{f.value}</span>
            <div className="h-2 overflow-hidden rounded-lg bg-[#1b2b44]"><div className={`h-full rounded-lg ${f.barTone}`} style={{ width: `${f.bar}%` }} /></div>
            <span className="text-[12.5px] text-[#8c9ab0]">{f.note}</span>
          </div>
        ))}
      </section>

      {/* The trials themselves come first. On a phone they used to sit under a screen and a half of
          statistics; the numbers now follow the list. */}
      <TrialManager academyName={academyName} academySlug={academySlug} classes={moveClasses} trials={allTrials.map(t => ({
        id: t.id,
        parentName: t.parent_name,
        parentEmail: t.parent_email,
        parentPhone: t.parent_phone,
        joinLinkSentAt: joinSentAt.get(t.id) ?? null,
        childName: t.child_name,
        childAge: t.child_age,
        groupName: (t.group as unknown as { name: string } | null)?.name || null,
        groupId: t.training_group_id ?? null,
        preferredDate: t.preferred_date,
        notes: t.notes,
        status: t.status,
        createdAt: t.created_at,
        // Phase 2.4 — exposes `updated_at` so the client can derive
        // stale_followup (>7d since the follow-up was marked sent).
        updatedAt: t.updated_at ?? null,
        reminder48h: t.reminder_48h_sent ?? false,
        reminder24h: t.reminder_24h_sent ?? false,
        reminder2h: t.reminder_2h_sent ?? false,
        followupSent: t.followup_sent ?? false,
        converted: t.converted ?? false,
      }))} />

      {/* Phase 2.7 placement fix — ConversionMetrics promoted here from
          /dashboard/trials/funnel. Lives in exactly one place so the
          numbers don't drift; /funnel still hosts the deeper
          FunnelDashboard visualization. */}
      <ConversionMetrics
        counts={conversion.counts}
        daysToConvertSamples={conversion.daysToConvertSamples}
        pendingFollowUpCount={followUpRows.length}
      />

    </div>
  )
}
