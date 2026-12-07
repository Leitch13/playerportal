'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'

/**
 * Academy policies form — per-club configuration of:
 *  - Cancellation notice period (days)
 *  - Refund policy (text)
 *  - Late-payment grace period (days)
 *  - Custom T&Cs text (academy's own terms)
 *
 * Used on the admin settings page. Saved to organisations table.
 */
export default function PoliciesForm({
  orgId,
  initial,
}: {
  orgId: string
  initial: {
    cancellation_notice_days: number
    cancellation_policy: string
    refund_policy: string
    late_payment_grace_days: number
    terms_text: string
  }
}) {
  const [noticeDays, setNoticeDays] = useState(initial.cancellation_notice_days.toString())
  const [cancellationPolicy, setCancellationPolicy] = useState(initial.cancellation_policy)
  const [refundPolicy, setRefundPolicy] = useState(initial.refund_policy)
  const [graceDays, setGraceDays] = useState(initial.late_payment_grace_days.toString())
  const [terms, setTerms] = useState(initial.terms_text)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError('')
    setSaved(false)
    try {
      const supabase = createClient()
      // Try the post-075 column set first; degrade gracefully if migration
      // 075 hasn't been applied yet (mirror migration-074 pattern).
      const fullPayload = {
        cancellation_notice_days: parseInt(noticeDays || '0', 10) || 0,
        cancellation_policy: cancellationPolicy.trim() || null,
        refund_policy: refundPolicy.trim() || null,
        late_payment_grace_days: parseInt(graceDays || '0', 10) || 0,
        terms_text: terms.trim() || null,
      }
      let { error: updateError } = await supabase
        .from('organisations')
        .update(fullPayload)
        .eq('id', orgId)
      if (updateError && updateError.code === '42703') {
        // Migration not yet applied — drop the new column and retry.
        const legacyPayload = { ...fullPayload }
        delete (legacyPayload as { cancellation_policy?: string | null }).cancellation_policy
        const retry = await supabase
          .from('organisations')
          .update(legacyPayload)
          .eq('id', orgId)
        updateError = retry.error
      }
      if (updateError) {
        setError(updateError.message)
      } else {
        setSaved(true)
        setTimeout(() => setSaved(false), 3000)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save')
    } finally {
      setSaving(false)
    }
  }

  const inputCls = 'w-full px-4 py-2.5 bg-[#0b1524] border border-[#293b58] rounded-[11px] text-white focus:outline-none focus:ring-2 focus:ring-[#4ecde6]/20 focus:border-[#4ecde6]/60 placeholder:text-white/40'

  return (
    <form onSubmit={handleSave} className="relative overflow-hidden rounded-3xl border border-[#243652] bg-gradient-to-b from-[#132238] to-[#0d1726] p-5 shadow-[0_18px_50px_-24px_rgba(0,0,0,0.9)] sm:p-7 space-y-6">
      <div>
        <h2 className="font-display text-xl font-extrabold tracking-[-0.01em] text-white">Academy Policies</h2>
        <p className="text-sm text-[#a9b6ca] mt-1">
          Set your notice period, refund policy, and T&amp;Cs. Shown to parents at signup and on your booking page.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-[13px] font-semibold text-[#c9d3e1] mb-1.5">
            Cancellation notice period
          </label>
          <div className="relative">
            <input
              type="number"
              min="0"
              max="365"
              value={noticeDays}
              onChange={(e) => setNoticeDays(e.target.value)}
              placeholder="0"
              className={inputCls + ' pr-14'}
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-[#8c9ab0]">days</span>
          </div>
          <p className="text-[12px] leading-relaxed text-[#8c9ab0] mt-1.5">
            How much notice parents must give to cancel. 0 = immediate. 30 is standard for UK academies.
          </p>
        </div>

        <div>
          <label className="block text-[13px] font-semibold text-[#c9d3e1] mb-1.5">
            Late-payment grace period
          </label>
          <div className="relative">
            <input
              type="number"
              min="0"
              max="90"
              value={graceDays}
              onChange={(e) => setGraceDays(e.target.value)}
              placeholder="0"
              className={inputCls + ' pr-14'}
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-[#8c9ab0]">days</span>
          </div>
          <p className="text-[12px] leading-relaxed text-[#8c9ab0] mt-1.5">
            Days after a failed payment before access is suspended. 7 is reasonable.
          </p>
        </div>
      </div>

      <div>
        <label className="block text-[13px] font-semibold text-[#c9d3e1] mb-1.5">
          Cancellation policy
        </label>
        <textarea
          value={cancellationPolicy}
          onChange={(e) => setCancellationPolicy(e.target.value)}
          rows={3}
          placeholder="e.g. We're sorry to see you go. Cancellations apply at the end of your current month. Please email us if circumstances change — we may be able to pause your subscription instead."
          className={inputCls + ' resize-none'}
          data-testid="cancellation-policy-textarea"
        />
        <p className="text-[12px] leading-relaxed text-[#8c9ab0] mt-1.5">
          Shown to parents in the cancel flow before they confirm. Falls back to a generic notice if blank.
        </p>
      </div>

      <div>
        <label className="block text-[13px] font-semibold text-[#c9d3e1] mb-1.5">
          Refund policy
        </label>
        <textarea
          value={refundPolicy}
          onChange={(e) => setRefundPolicy(e.target.value)}
          rows={3}
          placeholder="e.g. Refunds available within 7 days of payment for sessions not yet attended."
          className={inputCls + ' resize-none'}
        />
        <p className="text-[12px] leading-relaxed text-[#8c9ab0] mt-1.5">
          Shown to parents on the booking page and at signup. Keep it short and clear.
        </p>
      </div>

      <div>
        <label className="block text-[13px] font-semibold text-[#c9d3e1] mb-1.5">
          Terms &amp; Conditions
        </label>
        <textarea
          value={terms}
          onChange={(e) => setTerms(e.target.value)}
          rows={10}
          placeholder="Your academy's full T&Cs. Parents will tick a box agreeing to these at signup. Plain text or Markdown."
          className={inputCls + ' resize-y font-mono text-sm'}
        />
        <p className="text-[12px] leading-relaxed text-[#8c9ab0] mt-1.5">
          Public at <code className="text-white/60">/book/{'{'}your-slug{'}'}/terms</code>. Parents accept these at signup.
        </p>
      </div>

      {error && (
        <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">
          {error}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <div className="text-xs text-[#8c9ab0]">
          {saved ? <span className="text-emerald-300">Saved</span> : 'Changes apply immediately to new signups'}
        </div>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex h-[42px] items-center justify-center rounded-[11px] bg-[#4ecde6] px-[18px] text-sm font-semibold text-[#04141a] transition-colors hover:bg-[#8fe3f2] disabled:opacity-50"
        >
          {saving ? 'Saving…' : 'Save Policies'}
        </button>
      </div>
    </form>
  )
}
