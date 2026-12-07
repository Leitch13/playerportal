import { createClient } from '@supabase/supabase-js'
import EmailLoginLink from '@/components/EmailLoginLink'
import OpenAccountButton from './OpenAccountButton'

export const dynamic = 'force-dynamic'

/**
 * Success screen shown after Stripe Checkout completes a migration.
 * We don't depend on the webhook having run yet — this is a friendly holding
 * page that emails the parent a login link (they have no password yet).
 */
export default async function MigrationSuccessPage({
  params,
}: {
  params: Promise<{ token: string }>
}) {
  const { token } = await params

  const admin = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  )

  const { data: sub } = await admin
    .from('subscriptions')
    .select(`
      status,
      parent:profiles!subscriptions_parent_id_fkey(email, full_name),
      player:players(first_name),
      org:organisations(name, slug, primary_color)
    `)
    .eq('invite_token', token)
    .maybeSingle()

  const parent = sub?.parent as unknown as { email: string; full_name: string | null } | null
  const player = sub?.player as unknown as { first_name: string } | null
  const org = sub?.org as unknown as { name: string; slug: string; primary_color: string | null } | null

  // One cyan accent on every parent page (premium look, John 13 Oct 2026); the
  // academy's own colour (royal blue for some) clashed. org.primary_color is still
  // read above but no longer paints this page.
  const primary = '#4ecde6'
  const tick = (
    <div className="w-7 h-7 rounded-full border border-[#4ecde6]/30 bg-[#4ecde6]/10 flex items-center justify-center flex-shrink-0 mt-0.5">
      <svg className="w-3.5 h-3.5 text-[#4ecde6]" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
      </svg>
    </div>
  )

  return (
    <div className="min-h-screen bg-[#080e18] flex items-center justify-center p-4">
      <div className="relative max-w-md w-full overflow-hidden rounded-3xl border border-[#243652] bg-gradient-to-b from-[#132238] to-[#0d1726] shadow-[0_18px_50px_-24px_rgba(0,0,0,0.9)]">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-36 bg-[radial-gradient(80%_100%_at_50%_0%,rgba(78,205,230,0.18),transparent_65%)]" />
        <div className="relative px-6 pt-8 pb-6 text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full border border-[#4ecde6]/30 bg-[#4ecde6]/10 text-[#4ecde6] shadow-[0_0_40px_-8px_rgba(78,205,230,0.6)]">
            <svg className="h-8 w-8" fill="none" stroke="currentColor" strokeWidth={2.2} viewBox="0 0 24 24" aria-hidden>
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
          </div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-white/40 mb-2">Payment confirmed</p>
          <h1 className="text-2xl font-bold text-white mb-1">You&apos;re all set!</h1>
          <p className="text-sm text-white/60">
            {player?.first_name ? `${player.first_name}'s subscription is confirmed.` : 'Subscription confirmed.'}
          </p>
        </div>

        <div className="relative px-6 pb-6 space-y-5">
          <div className="space-y-3 rounded-2xl border border-white/[0.07] bg-black/20 p-4">
            <div className="flex items-start gap-3">
              {tick}
              <div>
                <p className="text-sm font-semibold text-white">Payment saved</p>
                <p className="text-xs text-white/50 mt-0.5">Your card is set up for monthly renewal.</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              {tick}
              <div>
                <p className="text-sm font-semibold text-white">Place secured</p>
                <p className="text-xs text-white/50 mt-0.5">Same class, same time, same coach.</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              {tick}
              <div>
                <p className="text-sm font-semibold text-white">Dashboard ready</p>
                <p className="text-xs text-white/50 mt-0.5">Track progress, view photos, message coaches — all in one place.</p>
              </div>
            </div>
          </div>

          <div className="pt-3 space-y-4">
            {/* Straight in, no email needed: WhatsApp invites reach families whose email doesn't (5 Nov 2026). */}
            <OpenAccountButton token={token} color={primary} />
            {/* No password yet (imported parents never had one): the emailed login link as well. */}
            <EmailLoginLink email={parent?.email || ''} auto onceKey={token} color={primary} />
          </div>
        </div>
      </div>
    </div>
  )
}
