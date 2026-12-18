/**
 * §4 Billing — payment method preview · last/next payment · outstanding · history link.
 *
 * "Update payment method" reuses the existing ManageBillingButton (opens
 * Stripe customer portal). All Stripe behaviour unchanged.
 */
import Link from 'next/link'
import ManageBillingButton from './ManageBillingButton'

export interface BillingFacts {
  hasStripeCustomer: boolean
  outstanding: number          // pence-free pounds
  totalPaid: number
  overdueCount: number
  lastPaymentDate: string | null
  lastPaymentAmount: number | null
  nextPaymentDate: string | null
  nextPaymentAmount: number | null
}

function fmtGBP(n: number | null): string {
  if (n == null) return '—'
  return '£' + n.toFixed(2)
}
function fmtDate(iso: string | null): string {
  if (!iso) return '—'
  try {
    return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
  } catch { return '—' }
}

export default function BillingPanel({ facts }: { facts: BillingFacts }) {
  return (
    <section className="space-y-3" data-testid="billing-panel" id="billing">
      <div className="flex items-baseline justify-between">
        <h2 className="text-[10px] font-semibold uppercase tracking-[0.12em] text-white/40">Billing</h2>
        <Link
          href="/dashboard/payments/statement"
          className="text-xs text-[#4ecde6] hover:text-[#7adeeb] font-semibold"
        >
          View payment history →
        </Link>
      </div>

      <div className="relative overflow-hidden rounded-3xl border border-[#243652] bg-gradient-to-b from-[#132238] to-[#0d1726] shadow-[0_18px_40px_-24px_rgba(0,0,0,0.9)] p-5 space-y-4">
        <div aria-hidden className="pointer-events-none absolute -right-16 -top-20 h-44 w-44 rounded-full bg-[#4ecde6]/10 blur-3xl" />
        {/* Update method CTA */}
        {facts.hasStripeCustomer && (
          <div className="relative flex items-center justify-between gap-3 flex-wrap pb-4 border-b border-white/[0.06]">
            <div className="flex-1 min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-white/40 mb-0.5">Payment method</p>
              <p className="text-sm text-white">Card on file via Stripe</p>
            </div>
            <ManageBillingButton />
          </div>
        )}

        {/* Last / Next payment grid */}
        <div className="relative grid grid-cols-2 gap-x-6 gap-y-3 text-sm">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-white/40 mb-0.5">Last payment</p>
            <p className="text-[19px] font-bold tabular-nums text-white">{fmtGBP(facts.lastPaymentAmount)}</p>
            <p className="text-xs text-white/40">{fmtDate(facts.lastPaymentDate)}</p>
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-white/40 mb-0.5">Next payment</p>
            <p className="text-[19px] font-bold tabular-nums text-white">{fmtGBP(facts.nextPaymentAmount)}</p>
            <p className="text-xs text-white/40" data-testid="billing-next-date">{facts.nextPaymentDate || facts.nextPaymentAmount == null ? fmtDate(facts.nextPaymentDate) : 'monthly, by card'}</p>
          </div>
        </div>

        {/* Outstanding pill */}
        {(facts.outstanding > 0 || facts.overdueCount > 0) && (
          <div className="relative rounded-2xl p-3 bg-[#e0736d]/10 border border-[#e0736d]/30 flex items-center gap-3 flex-wrap">
            <svg aria-hidden className="h-5 w-5 shrink-0 text-[#e0736d]" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" /></svg>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-rose-200">
                {fmtGBP(facts.outstanding)} outstanding
                {facts.overdueCount > 0 && <span className="text-rose-300/80 font-medium"> · {facts.overdueCount} overdue payment{facts.overdueCount !== 1 ? 's' : ''}</span>}
              </p>
              <p className="text-xs text-rose-300/70 mt-0.5">Tap below to update your card or settle the balance.</p>
            </div>
            {facts.hasStripeCustomer && <ManageBillingButton />}
          </div>
        )}

        {/* Stats footer */}
        <div className="relative flex items-center justify-between gap-3 pt-3 border-t border-white/[0.06] text-xs text-white/50">
          <span>Total paid all-time</span>
          <span className="text-white/80 font-semibold tabular-nums">{fmtGBP(facts.totalPaid)}</span>
        </div>
      </div>
    </section>
  )
}
