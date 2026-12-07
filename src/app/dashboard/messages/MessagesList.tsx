/**
 * MessagesList — Day 1 server-rendered messages view.
 *
 * Reads the LEGACY `messages` table (the active messaging system as of
 * Day 1) and renders threads grouped by `thread_id`. Each thread shows
 * the participants, last message snippet, unread badge, and (when
 * available) the delivery_status for the most recent message.
 *
 * No client interactivity beyond clicking a thread (links to a
 * pre-existing thread route OR renders inline). Replaces the previous
 * MessagingHub component on the /dashboard/messages page, which was
 * silently rendering an empty list because it read from the unused
 * `conversations` table.
 *
 * The older MessagingHub.tsx is left in place for archaeology but is
 * no longer imported by the route.
 */
import Link from 'next/link'
import type { MessageRow, Thread } from '@/lib/messages-derive'

export default function MessagesList({
  currentUserId,
  threads,
  viewerIsParent = false,
}: {
  currentUserId: string
  threads: Thread[]
  /** Parents see their own wording on the empty state (no academy-only hints). */
  viewerIsParent?: boolean
}) {
  if (threads.length === 0) {
    return (
      <div className="relative overflow-hidden rounded-3xl border border-[#243652] bg-gradient-to-b from-[#132238] to-[#0d1726] p-8 text-center shadow-[0_18px_50px_-24px_rgba(0,0,0,0.9)] sm:p-10">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-36 bg-[radial-gradient(120%_100%_at_50%_0%,rgba(78,205,230,0.14),transparent_60%)]" />
        <span className="relative mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[#4ecde6]/30 bg-[#4ecde6]/[0.08] text-[#4ecde6]">
          <ChatIcon className="h-6 w-6" />
        </span>
        <p className="relative mt-4 font-display text-lg font-bold text-white">No messages yet.</p>
        <p className="relative mx-auto mt-1 max-w-md text-sm text-[#a9b6ca]">
          {viewerIsParent
            ? 'When the academy messages you, it will appear here. You can also start a conversation with the button above.'
            : 'Start a conversation using the form above or via the deep-link from the Parents list.'}
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <h2 className="px-1 font-display text-lg font-bold text-white">Your conversations</h2>
      <div className="overflow-hidden rounded-3xl border border-[#243652] bg-gradient-to-b from-[#132238] to-[#0d1726] shadow-[0_18px_50px_-24px_rgba(0,0,0,0.9)]">
        <ul className="divide-y divide-white/[0.06]">
        {threads.map(t => {
          const other = t.participants.find(p => p.id !== currentUserId)
          const otherName = other?.full_name || 'Unknown'
          const otherRole = other?.role || ''
          const isInbound = t.lastMessage.sender_id !== currentUserId
          const senderLabel = isInbound ? otherName : 'You'
          const snippet = t.lastMessage.body.length > 160
            ? t.lastMessage.body.slice(0, 160) + '…'
            : t.lastMessage.body
          const when = new Date(t.lastMessage.created_at).toLocaleString('en-GB', {
            day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
          })
          const unread = t.unreadCount > 0
          return (
            <li key={t.threadId}>
            <Link
              href={`/dashboard/messages/${t.threadId}`}
              className={`group flex items-start gap-3 p-4 transition-colors hover:bg-white/[0.035] focus:bg-white/[0.05] focus:outline-none sm:gap-4 sm:px-5 ${unread ? 'bg-[#4ecde6]/[0.04]' : ''}`}
            >
              <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold ${unread ? 'bg-[#4ecde6]/[0.14] text-[#4ecde6] ring-2 ring-[#4ecde6]/60 ring-offset-2 ring-offset-[#122035]' : 'bg-white/[0.06] text-[#c9d3e1]'}`} aria-hidden>
                {otherName.charAt(0).toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className={`truncate text-[15px] ${unread ? 'font-bold text-white' : 'font-semibold text-white'}`}>{otherName}</span>
                    {otherRole && (
                      <span className="rounded-full border border-white/[0.08] bg-white/[0.04] px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.1em] text-[#a9b6ca]">{otherRole}</span>
                    )}
                    {unread && (
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#4ecde6]/30 bg-[#4ecde6]/[0.12] px-2 py-0.5 text-[10px] font-bold text-[#4ecde6]">
                        <i className="h-1.5 w-1.5 rounded-full bg-[#4ecde6]" />
                        {t.unreadCount} new
                      </span>
                    )}
                  </div>
                  <span className="shrink-0 whitespace-nowrap pt-0.5 text-[11px] tabular-nums text-[#8c9ab0]">{when}</span>
                </div>
                {t.subject && (
                  <p className="mt-0.5 truncate text-[13px] font-semibold text-[#c9d3e1]">{t.subject}</p>
                )}
                <p className="mt-1 break-words text-[13px] leading-relaxed text-[#a9b6ca]">
                  <span className="text-[#7d8ba3]">{senderLabel}:</span> {snippet}
                </p>
                <DeliveryStatusChip msg={t.lastMessage} isInbound={isInbound} />
              </div>
              <svg className="mt-3 hidden h-4 w-4 shrink-0 text-white/30 transition-colors group-hover:text-[#4ecde6] sm:block" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden><path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" /></svg>
            </Link>
            </li>
          )
        })}
        </ul>
      </div>
      <p className="px-1 text-[12px] text-[#7d8ba3]">
        Conversations are grouped by thread. Click any row to open the full thread.
      </p>
    </div>
  )
}

function ChatIcon({ className = '' }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    </svg>
  )
}

/** Small line icons for the delivery line (no emoji). */
function DeliveryIcon({ kind }: { kind: 'ok' | 'fail' | 'warn' | 'wait' }) {
  const d = kind === 'ok' ? 'M5 13l4 4L19 7' : kind === 'fail' ? 'M6 6l12 12M18 6L6 18' : kind === 'warn' ? 'M12 8v5M12 16.5h.01' : 'M12 7v5l3 2'
  return (
    <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {kind === 'wait' && <circle cx="12" cy="12" r="9" />}
      <path d={d} />
    </svg>
  )
}

function DeliveryStatusChip({ msg, isInbound }: { msg: MessageRow; isInbound: boolean }) {
  if (isInbound) return null  // we don't show delivery state for messages we received
  const status = msg.delivery_status
  if (!status) return null  // migration 074 not applied yet OR pre-Day-1 row
  if (status === 'sent' || status === 'delivered') {
    return (
      <span className="mt-1.5 inline-flex items-center gap-1 text-[11px] text-[#7fd4ab]">
        <DeliveryIcon kind="ok" />
        Delivered via {msg.channel || 'email'}
      </span>
    )
  }
  if (status === 'failed') {
    return (
      <span className="mt-1.5 inline-flex items-center gap-1 text-[11px] text-rose-300" title={msg.delivery_failure_reason || ''}>
        <DeliveryIcon kind="fail" />
        Delivery failed — see details
      </span>
    )
  }
  if (status === 'skipped') {
    return (
      <span className="mt-1.5 inline-flex items-center gap-1 text-[11px] text-[#e2bc7a]" title={msg.delivery_failure_reason || ''}>
        <DeliveryIcon kind="warn" />
        Email skipped (no email on file)
      </span>
    )
  }
  if (status === 'pending') {
    return (
      <span className="mt-1.5 inline-flex items-center gap-1 text-[11px] text-[#a9b6ca]">
        <DeliveryIcon kind="wait" />
        Sending…
      </span>
    )
  }
  return null
}
