/**
 * ThreadView — server-rendered list of messages in a single thread.
 *
 * Renders each message as a chat bubble (left = inbound, right = sent
 * by current user). Surfaces the delivery_status chip on outbound
 * messages when migration 074 is applied; gracefully omits otherwise.
 *
 * No client state, no hooks — the reply form is a separate client
 * component (ThreadReplyForm) that POSTs to /api/messages/send.
 */

interface MessageRow {
  id: string
  thread_id: string | null
  sender_id: string
  recipient_id: string
  subject: string | null
  body: string
  read: boolean
  created_at: string
  channel?: string | null
  delivery_status?: string | null
  delivery_failure_reason?: string | null
}

interface ProfileLite {
  id: string
  full_name: string | null
  role: string | null
  email: string | null
}

export default function ThreadView({
  currentUserId,
  messages,
  profileMap,
}: {
  currentUserId: string
  messages: MessageRow[]
  profileMap: Map<string, ProfileLite>
}) {
  return (
    <div className="rounded-3xl border border-[#243652] bg-gradient-to-b from-[#132238] to-[#0d1726] p-4 shadow-[0_18px_50px_-24px_rgba(0,0,0,0.9)] sm:p-5 space-y-4" data-testid="thread-view">
      {messages.map(m => {
        const isMine = m.sender_id === currentUserId
        const sender = profileMap.get(m.sender_id)
        const senderName = isMine ? 'You' : (sender?.full_name || 'Unknown')
        const when = new Date(m.created_at).toLocaleString('en-GB', {
          day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
        })
        return (
          <div key={m.id} className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[88%] min-w-0 sm:max-w-[80%] sm:min-w-[180px] rounded-2xl px-4 py-3 ${isMine ? 'rounded-br-md bg-[#4ecde6]/[0.09] border border-[#4ecde6]/25' : 'rounded-bl-md bg-[#0b1524]/70 border border-white/[0.07]'}`}>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mb-1">
                <span className={`text-[10px] uppercase tracking-[0.12em] font-bold ${isMine ? 'text-[#4ecde6]' : 'text-[#c9d3e1]'}`}>{senderName}</span>
                {!isMine && sender?.role && (
                  <span className="text-[9px] uppercase tracking-[0.12em] font-bold text-[#8c9ab0]">· {sender.role}</span>
                )}
                <span className="ml-auto text-[11px] text-[#8c9ab0] tabular-nums">{when}</span>
              </div>
              {m.subject && messages.indexOf(m) === 0 && (
                <p className="text-[13px] font-semibold text-white mb-1">{m.subject}</p>
              )}
              <p className="text-sm leading-relaxed text-white/90 whitespace-pre-wrap break-words">{m.body}</p>
              {isMine && <DeliveryStatusChip msg={m} />}
            </div>
          </div>
        )
      })}
    </div>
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

function DeliveryStatusChip({ msg }: { msg: MessageRow }) {
  const status = msg.delivery_status
  if (!status) return null
  if (status === 'sent' || status === 'delivered') {
    return (
      <span className="inline-flex items-center gap-1 mt-1.5 text-[11px] text-[#7fd4ab]">
        <DeliveryIcon kind="ok" />
        Delivered via {msg.channel || 'email'}
      </span>
    )
  }
  if (status === 'failed') {
    return (
      <span className="inline-flex items-center gap-1 mt-1.5 text-[11px] text-rose-300" title={msg.delivery_failure_reason || ''}>
        <DeliveryIcon kind="fail" />
        Delivery failed
      </span>
    )
  }
  if (status === 'skipped') {
    return (
      <span className="inline-flex items-center gap-1 mt-1.5 text-[11px] text-[#e2bc7a]" title={msg.delivery_failure_reason || ''}>
        <DeliveryIcon kind="warn" />
        Email skipped (no email on file)
      </span>
    )
  }
  if (status === 'pending') {
    return (
      <span className="inline-flex items-center gap-1 mt-1.5 text-[11px] text-[#a9b6ca]">
        <DeliveryIcon kind="wait" />
        Sending…
      </span>
    )
  }
  return null
}
