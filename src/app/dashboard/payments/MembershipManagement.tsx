/**
 * §5 Membership Management — actions, not products.
 *
 * Policy summary + 5-button action grid:
 *   • Add Another Class      → /dashboard/schedule
 *   • Add Sibling             → /dashboard/children
 *   • Upgrade Membership      → /dashboard/upgrade
 *   • Message Academy         → /dashboard/messages
 *   • Cancel Subscription     → /dashboard/payments/cancel  (validated polished flow)
 *
 * Every link points at an existing validated route. No new business logic.
 */
import Link from 'next/link'
// Sprint 6 — optional WhatsApp card. Hidden when academy has no phone.
import WhatsAppButton from '@/components/WhatsAppButton'
import { WA_TEMPLATES } from '@/lib/whatsapp'

export default function MembershipManagement({
  hasActiveSub,
  noticeDays,
  policyText,
  academyName,
  academyWhatsappPhone,
  firstChildFirstName,
}: {
  hasActiveSub: boolean
  noticeDays: number
  policyText: string | null
  academyName: string
  academyWhatsappPhone?: string | null
  firstChildFirstName?: string | null
}) {
  return (
    <section className="space-y-3" data-testid="membership-management">
      <h2 className="text-[10px] font-semibold uppercase tracking-[0.12em] text-white/40">Membership management</h2>

      {/* Policy summary — only shown when parent has an active sub */}
      {hasActiveSub && (
        <div className="rounded-2xl border border-[#243652] bg-[#0b1524] p-4 space-y-1" data-testid="policy-summary">
          <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-white/40">{academyName}&apos;s cancellation policy</p>
          <p className="text-sm text-white/85">
            {noticeDays > 0 ? (
              <>This academy requires <strong className="text-white">{noticeDays} day{noticeDays === 1 ? '' : 's'}</strong> notice for cancellation.</>
            ) : (
              <>This academy has no minimum notice period — cancellations take effect at the end of your billing month.</>
            )}
          </p>
          {policyText && (
            <p className="text-xs text-white/55 leading-relaxed mt-2 border-t border-white/[0.06] pt-2 whitespace-pre-wrap">{policyText}</p>
          )}
        </div>
      )}

      {/* Sprint 6 — Contact academy on WhatsApp.
          Hidden when the academy hasn't set contact_phone. Uses
          buildWhatsappUrl + WA_TEMPLATES so the message is pre-filled
          ("Hi <academy>, this is <child>'s parent — quick question."). */}
      {academyWhatsappPhone && (
        <div
          className="rounded-2xl border border-[#243652] bg-[#0b1524] p-4 flex items-center gap-3 flex-wrap"
          data-testid="parent-hub-whatsapp-card"
        >
          <div className="flex-1 min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-white/40 text-white/60">
              Contact academy on WhatsApp
            </p>
            <p className="text-[11px] text-white/55 mt-0.5">
              Got a quick question? Message {academyName} directly.
            </p>
          </div>
          <WhatsAppButton
            phone={academyWhatsappPhone}
            message={WA_TEMPLATES.parentToAcademyHi({
              academyName,
              childName: firstChildFirstName || undefined,
            })}
            label="Open chat"
            testId="parent-hub-whatsapp-button"
          />
        </div>
      )}

      {/* Action grid */}
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-2.5">
        <ActionCard
          href="/dashboard/schedule"
          icon=""
          label="Add Another Class"
          subline="Browse the schedule"
          testId="action-add-class"
        />
        <ActionCard
          href="/dashboard/children"
          icon=""
          label="Add Sibling"
          subline="Register another child"
          testId="action-add-sibling"
        />
        <ActionCard
          href="/dashboard/upgrade"
          icon=""
          label="Upgrade Membership"
          subline="Move to a higher plan"
          testId="action-upgrade"
        />
        <ActionCard
          href="/dashboard/messages"
          icon=""
          label="Message Academy"
          subline="Reach your coach directly"
          testId="action-message"
        />
        {hasActiveSub && (
          <ActionCard
            href="/dashboard/payments/cancel"
            icon=""
            label="Cancel Subscription"
            subline="With save-offer + policy"
            testId="action-cancel-sub"
            tone="danger"
          />
        )}
      </div>
    </section>
  )
}

function ActionCard({
  href,
  icon,
  label,
  subline,
  testId,
  tone = 'default',
}: {
  href: string
  icon: string
  label: string
  subline: string
  testId: string
  tone?: 'default' | 'danger'
}) {
  const isDanger = tone === 'danger'
  return (
    <Link
      href={href}
      data-testid={testId}
      className={`block p-4 rounded-2xl border transition-colors active:scale-[0.99] ${
        isDanger
          ? 'bg-[#0b1524] border-[#e0736d]/25 hover:border-[#e0736d]/50'
          : 'bg-[#0b1524] border-[#243652] hover:border-[#4ecde6]/40'
      }`}
    >
      {/* Line icon (never emoji); `icon` stays for callers that pass one */}
      <div className={`mb-2.5 flex h-8 w-8 items-center justify-center rounded-lg border ${isDanger ? 'border-[#e0736d]/30 text-[#e0736d]' : 'border-[#243652] text-[#4ecde6]'}`} aria-hidden>
        {icon || <ActionIcon testId={testId} />}
      </div>
      <p className={`text-sm font-bold mb-0.5 ${isDanger ? 'text-[#f0a29d]' : 'text-white'}`}>{label}</p>
      <p className={`text-[11px] ${isDanger ? 'text-[#e0736d]/80' : 'text-white/50'}`}>{subline}</p>
    </Link>
  )
}

// Small line icons for the action grid, picked by the card's test id.
function ActionIcon({ testId }: { testId: string }) {
  const d: Record<string, string> = {
    'action-add-class': 'M8 7V3m8 4V3M4 11h16M5 5h14a1 1 0 011 1v13a1 1 0 01-1 1H5a1 1 0 01-1-1V6a1 1 0 011-1zm7 9v4m-2-2h4',
    'action-add-sibling': 'M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2M9 11a4 4 0 100-8 4 4 0 000 8zm10-3v6m-3-3h6',
    'action-upgrade': 'M5 15l7-7 7 7',
    'action-message': 'M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.86 9.86 0 01-4-.8L3 20l1.3-3.9A7.96 7.96 0 013 12c0-4.418 4.03-8 9-8s9 3.582 9 8z',
    'action-cancel-sub': 'M6 18L18 6M6 6l12 12',
  }
  return (
    <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" d={d[testId] || 'M9 5l7 7-7 7'} />
    </svg>
  )
}
