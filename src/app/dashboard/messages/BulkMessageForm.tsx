'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

type Group = { id: string; name: string }

/**
 * BulkMessageForm — multi-recipient fan-out send to the in-app messages
 * table. Phase 2.3b extends the existing component with an optional
 * `customRecipientIds` mode so a deep-link from the Parents page can
 * pre-populate an arbitrary cohort instead of the three built-in modes
 * (all / group / overdue).
 *
 * Day 1 UPDATE — the form now POSTs to /api/messages/send. The server
 * route handles BOTH the messages.insert (legacy schema, same columns)
 * AND the email delivery via Resend. Previously this component only did
 * the insert; no email ever reached the parent.
 *
 * The 'custom' mode is opt-in via props — when omitted, the component
 * behaves exactly as it did before.
 */
export default function BulkMessageForm({
  parents = [],
  groups = [],
  orgId,
  customRecipientIds,
  customRecipientLabels,
  autoOpen,
}: {
  parents?: { id: string; full_name: string }[]
  groups?: Group[]
  orgId: string
  // When provided + non-empty, a fourth 'custom' mode is exposed and the
  // component auto-mounts open (if autoOpen=true) with that mode selected.
  customRecipientIds?: string[]
  customRecipientLabels?: Record<string, string>
  autoOpen?: boolean
}) {
  const router = useRouter()
  const hasCustom = !!customRecipientIds && customRecipientIds.length > 0
  const [open, setOpen] = useState(!!autoOpen && hasCustom)
  const [mode, setMode] = useState<'all' | 'group' | 'overdue' | 'custom'>(hasCustom ? 'custom' : 'all')
  const [groupId, setGroupId] = useState('')
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [loading, setLoading] = useState(false)
  const [sent, setSent] = useState(0)
  // Sprint M1 (MF-5) — inline error + soft-fail warning replace alert()s
  // so a failed bulk send doesn't blow away the message body the academy
  // owner just typed. Retry button re-fires handleSubmit without resetting
  // state.
  const [error, setError] = useState<string | null>(null)
  const [warning, setWarning] = useState<string | null>(null)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setSent(0)
    setError(null)
    setWarning(null)

    const supabase = createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) { setLoading(false); return }

    let recipientIds: string[] = []

    if (mode === 'custom' && customRecipientIds) {
      // Deep-link cohort: use the pre-validated set passed in via props.
      // The server entry validated org membership + role before passing.
      recipientIds = customRecipientIds
    } else if (mode === 'all') {
      recipientIds = parents.map((p) => p.id)
    } else if (mode === 'group' && groupId) {
      // Get players in selected group, then their parent IDs
      const { data: enrolments } = await supabase
        .from('enrolments')
        .select('player:players(parent_id)')
        .eq('group_id', groupId)
        .eq('status', 'active')

      const parentIdSet = new Set<string>()
      for (const e of enrolments || []) {
        const player = e.player as unknown as { parent_id: string }
        if (player?.parent_id) parentIdSet.add(player.parent_id)
      }
      recipientIds = [...parentIdSet]
    } else if (mode === 'overdue') {
      const { data: overduePayments } = await supabase
        .from('payments')
        .select('parent_id')
        .eq('status', 'overdue')

      const parentIdSet = new Set<string>()
      for (const p of overduePayments || []) {
        if (p.parent_id) parentIdSet.add(p.parent_id)
      }
      recipientIds = [...parentIdSet]
    }

    if (recipientIds.length === 0) {
      setError('No recipients found for the selected criteria.')
      setLoading(false)
      return
    }

    // Day 1 — route through the unified send API so each row gets BOTH
    // inserted AND emailed. Server-side validation re-checks org membership
    // for every recipient (defence-in-depth) and the per-row delivery
    // status is persisted (after migration 074).
    try {
      const res = await fetch('/api/messages/send', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          recipientIds,
          subject: subject || null,
          body,
        }),
      })
      const json = await res.json().catch(() => ({} as { ok?: boolean; sent?: number; emailed?: number; failed?: number; error?: string }))
      if (!res.ok || !json.ok) {
        setError((json as { error?: string }).error || `Send failed (HTTP ${res.status}). Tap Retry to try again.`)
      } else {
        // Show the actual delivery count, not just the inserted count, so
        // the academy owner can tell if any sends silently failed.
        const sentN = json.sent ?? 0
        const emailedN = json.emailed ?? 0
        setSent(sentN)
        const summary = sentN === emailedN
          ? null
          : `${sentN - emailedN} stored but email delivery failed or skipped (no email on file). Check delivery status soon.`
        if (summary) setWarning(summary)
        setSubject('')
        setBody('')
        setTimeout(() => {
          setOpen(false)
          setSent(0)
          router.refresh()
        }, 2500)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Send failed. Tap Retry to try again.')
    }
    setLoading(false)
  }

  // MF-5 — Retry re-submits with the body the user already typed.
  function handleRetry() {
    handleSubmit({ preventDefault() {} } as React.FormEvent)
  }

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="inline-flex h-[42px] items-center justify-center rounded-[11px] bg-[#4ecde6] px-[18px] text-sm font-semibold text-[#04141a] transition-colors hover:bg-[#8fe3f2]"
      >
        Bulk Message
      </button>
    )
  }

  // Modes available in the UI — `custom` only when the prop set is non-empty.
  const availableModes: Array<'all' | 'group' | 'overdue' | 'custom'> = hasCustom
    ? ['custom']
    : ['all', 'group', 'overdue']

  // Display chips for the custom cohort
  const customNames = (customRecipientIds || []).map(id => customRecipientLabels?.[id] || id)

  return (
    // Sprint M1 (MF-1) — flex column + max-height so the action row sticks
    // to the bottom of the panel above the soft keyboard on mobile.
    <div className="relative overflow-hidden rounded-3xl border border-[#243652] bg-gradient-to-b from-[#132238] to-[#0d1726] p-5 shadow-[0_18px_50px_-24px_rgba(0,0,0,0.9)] sm:p-7 flex flex-col max-h-[calc(100dvh-8rem)]">
      <h2 className="font-display text-xl font-extrabold tracking-[-0.01em] text-white mb-4 shrink-0">
        {hasCustom
          ? `Message ${customRecipientIds!.length} ${customRecipientIds!.length === 1 ? 'recipient' : 'recipients'}`
          : 'Bulk Message'}
      </h2>

      {sent > 0 && (
        <div className="flex items-center gap-2 rounded-2xl border border-[#4ecde6]/30 bg-[#4ecde6]/[0.08] px-4 py-3 text-sm font-semibold text-[#4ecde6] mb-4 shrink-0">
          Sent to {sent} parent{sent !== 1 ? 's' : ''}!
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4 flex flex-col min-h-0 flex-1">
        {/* Mode toggles — hidden when in custom-only mode for a cleaner UX */}
        {availableModes.length > 1 && (
          <div>
            <label className="block text-[13px] font-semibold text-[#c9d3e1] mb-2">Send to</label>
            <div className="flex flex-wrap gap-2">
              {availableModes.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  className={`px-3.5 py-2 rounded-full border text-xs font-semibold transition-colors ${
                    mode === m
                      ? 'border-[#4ecde6] bg-[#4ecde6] text-[#04141a]'
                      : 'border-[#293b58] text-[#a9b6ca] hover:text-white'
                  }`}
                >
                  {m === 'all' ? `All Parents (${parents.length})` :
                   m === 'group' ? 'Parents in Group' :
                   m === 'overdue' ? 'Parents with Overdue' :
                   `Custom (${customRecipientIds?.length || 0})`}
                </button>
              ))}
            </div>
          </div>
        )}

        {mode === 'group' && (
          <div>
            <label className="block text-[13px] font-semibold text-[#c9d3e1] mb-1.5">Select Group</label>
            <select
              value={groupId}
              onChange={(e) => setGroupId(e.target.value)}
              required
              className="w-full rounded-[11px] border border-[#293b58] bg-[#0b1524] px-3.5 py-2.5 text-sm text-white placeholder-white/40 focus:border-[#4ecde6]/60 focus:outline-none focus:ring-2 focus:ring-[#4ecde6]/20"
            >
              <option value="">Choose a group...</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>{g.name}</option>
              ))}
            </select>
          </div>
        )}

        {mode === 'custom' && hasCustom && (
          <div>
            <label className="block text-[13px] font-semibold text-[#c9d3e1] mb-1.5">Recipients ({customRecipientIds!.length})</label>
            <div className="flex flex-wrap gap-1.5 p-3 rounded-2xl border border-white/[0.07] bg-[#0b1524]/60 max-h-32 overflow-y-auto">
              {customNames.map((n, i) => (
                <span key={i} className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#4ecde6]/15 text-[#4ecde6] border border-[#4ecde6]/30">
                  {n}
                </span>
              ))}
            </div>
            <p className="text-[12px] leading-relaxed text-[#8c9ab0] mt-1.5">Picked for you from the Parents page. Each person gets one message in their account and an email to the address on their profile.</p>
          </div>
        )}

        <div>
          <label className="block text-[13px] font-semibold text-[#c9d3e1] mb-1.5">Subject</label>
          <input
            type="text"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder=""
            className="w-full rounded-[11px] border border-[#293b58] bg-[#0b1524] px-3.5 py-2.5 text-sm text-white placeholder-white/40 focus:border-[#4ecde6]/60 focus:outline-none focus:ring-2 focus:ring-[#4ecde6]/20"
          />
        </div>

        <div>
          <label className="block text-[13px] font-semibold text-[#c9d3e1] mb-1.5">Message *</label>
          {/* MF-1 — textarea grows from 5 rows on desktop to ~40dvh max
              on mobile so the field gets big when the keyboard's not up
              and scrolls inside its bounds once you start typing. */}
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            required
            rows={5}
            placeholder="Write your message here..."
            className="w-full rounded-[11px] border border-[#293b58] bg-[#0b1524] px-3.5 py-2.5 text-sm text-white placeholder-white/40 focus:border-[#4ecde6]/60 focus:outline-none focus:ring-2 focus:ring-[#4ecde6]/20 min-h-[120px] sm:min-h-[150px] max-h-[40dvh] resize-y"
          />
        </div>

        {/* MF-5 — inline error + soft-fail warning. Replaces alert(). */}
        {error && (
          <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs sm:text-sm text-rose-300">
            <div className="font-medium">Couldn&apos;t send your message</div>
            <div className="text-rose-300/80 mt-0.5">{error}</div>
          </div>
        )}
        {warning && !error && (
          <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs sm:text-sm text-amber-300">
            {warning}
          </div>
        )}

        {/* MF-1 — sticky action row above mobile keyboard. */}
        <div className="sticky bottom-0 -mx-5 sm:-mx-7 -mb-5 sm:-mb-7 px-5 sm:px-7 py-3 mt-auto bg-[#0d1726] border-t border-white/[0.07] flex gap-2 flex-wrap shrink-0">
          <button
            type="submit"
            disabled={loading}
            className="px-[18px] py-2.5 sm:py-2 bg-[#4ecde6] text-[#04141a] rounded-[11px] text-sm font-semibold hover:bg-[#8fe3f2] disabled:opacity-50 transition-colors flex-1 sm:flex-none min-h-[44px]"
          >
            {loading
              ? 'Sending...'
              : mode === 'custom'
                ? `Send to ${customRecipientIds!.length}`
                : `Send to ${mode === 'all' ? 'All' : mode === 'group' ? 'Group' : 'Overdue'}`}
          </button>
          {error && !loading && (
            <button
              type="button"
              onClick={handleRetry}
              className="px-4 py-2.5 sm:py-2 bg-rose-500/15 text-rose-200 border border-rose-500/30 rounded-[11px] text-sm font-medium hover:bg-rose-500/25 transition-colors min-h-[44px]"
            >
              Retry
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="px-4 py-2.5 sm:py-2 border border-white/[0.12] rounded-[11px] text-sm font-semibold text-white hover:border-[#4ecde6] transition-colors min-h-[44px]"
          >
            Cancel
          </button>
        </div>
      </form>
    </div>
  )
}
