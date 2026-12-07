import Stripe from 'stripe'
import { createClient as createAdminClient } from '@supabase/supabase-js'
import { listPlatformInvoices } from '@/lib/platform-invoice'

// Billing → Invoices: every Player Portal invoice for this academy, from Stripe,
// with the official PDF. Read-only. Server component; the org id comes from the
// signed-in admin's own profile (the page checks role before rendering this).

const gbp = (pence: number) => `£${(pence / 100).toFixed(2)}`
const day = (ts: number | null | undefined) =>
  ts ? new Date(ts * 1000).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : '—'

const STATUS: Record<string, { label: string; cls: string }> = {
  paid: { label: 'Paid', cls: 'bg-[#67c79a]/[0.12] text-[#7fd4ab]' },
  open: { label: 'Due', cls: 'bg-[#d8a95a]/[0.12] text-[#e2bc7a]' },
  uncollectible: { label: 'Unpaid', cls: 'bg-red-400/10 text-red-300' },
  void: { label: 'Void', cls: 'bg-white/5 text-white/40' },
}

export default async function Invoices({ orgId }: { orgId: string }) {
  const admin = createAdminClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
  const { data: org } = await admin.from('organisations').select('platform_stripe_subscription_id').eq('id', orgId).maybeSingle()
  const subId = (org?.platform_stripe_subscription_id as string | null) || null

  let invoices: Stripe.Invoice[] = []
  let failed = false
  if (subId && process.env.STRIPE_SECRET_KEY) {
    try {
      const stripe = new Stripe(process.env.STRIPE_SECRET_KEY)
      invoices = await listPlatformInvoices(stripe, subId)
    } catch {
      failed = true
    }
  }

  return (
    <section id="invoices" className="rounded-3xl border border-[#243652] bg-gradient-to-b from-[#132238] to-[#0d1726] p-5 shadow-[0_18px_40px_rgba(0,0,0,0.32)] sm:p-6">
      <h2 className="flex items-center gap-2 font-display text-[17px] font-bold tracking-[-0.01em] text-white">
        <svg className="h-[18px] w-[18px] text-[#4ecde6]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8} aria-hidden><path strokeLinecap="round" strokeLinejoin="round" d="M7 3h7l5 5v13H7a2 2 0 01-2-2V5a2 2 0 012-2z" /><path strokeLinecap="round" d="M14 3v5h5M9 13h6M9 17h4" /></svg>
        Invoices
      </h2>
      <p className="mt-1 text-[13px] text-[#a9b6ca]">Your Player Portal invoices. Each one is also emailed to you when it&apos;s paid.</p>
      {failed ? (
        <p className="mt-4 text-sm text-[#a9b6ca]">Invoices couldn&apos;t be loaded just now. Refresh in a moment.</p>
      ) : invoices.length === 0 ? (
        <p className="mt-4 text-sm text-[#a9b6ca]">No invoices yet. Your first one appears here once your plan is paid.</p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[10px] uppercase tracking-[0.12em] text-[#8c9ab0]">
                <th className="py-2 pr-3 font-semibold">Date</th>
                <th className="py-2 pr-3 font-semibold">Invoice</th>
                <th className="py-2 pr-3 font-semibold text-right">Amount</th>
                <th className="py-2 pr-3 font-semibold">Status</th>
                <th className="py-2 font-semibold" />
              </tr>
            </thead>
            <tbody>
              {invoices.map((inv) => {
                const st = STATUS[inv.status || ''] || { label: inv.status || '—', cls: 'bg-white/5 text-white/50' }
                return (
                  <tr key={inv.id} className="border-t border-white/[0.06] text-white">
                    <td className="py-2.5 pr-3 whitespace-nowrap">{day(inv.status_transitions?.paid_at ?? inv.created)}</td>
                    <td className="py-2.5 pr-3 font-mono text-xs text-[#c4cfdf]">{inv.number || inv.id}</td>
                    <td className="py-2.5 pr-3 text-right font-semibold tabular-nums">{gbp(inv.amount_paid || inv.amount_due || 0)}</td>
                    <td className="py-2.5 pr-3"><span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${st.cls}`}>{st.label}</span></td>
                    <td className="py-2.5 text-right whitespace-nowrap">
                      {inv.invoice_pdf && <a href={inv.invoice_pdf} target="_blank" rel="noopener" className="text-xs font-semibold text-[#4ecde6] hover:underline">Download PDF</a>}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
