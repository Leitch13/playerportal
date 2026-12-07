'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

/**
 * ThreadReplyForm — client reply composer for the thread view.
 *
 * Posts to /api/messages/send with the EXISTING threadId so the reply
 * lands on the same conversation. After a successful send, refreshes
 * the route so the new message + delivery chip appear immediately.
 *
 * Works for both admin/coach (replying to a parent) and parent
 * (replying to staff) once the API allows it.
 */
export default function ThreadReplyForm({
  threadId,
  recipientId,
  recipientName,
  subject,
}: {
  threadId: string
  recipientId: string
  recipientName: string
  subject: string | null
}) {
  const router = useRouter()
  const [body, setBody] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setSuccess(false)
    if (!body.trim()) return
    setSending(true)
    try {
      const res = await fetch('/api/messages/send', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          recipientIds: [recipientId],
          subject,           // preserve original subject on replies
          body: body.trim(),
          threadId,
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok || !json.ok) {
        setError((json as { error?: string }).error || `HTTP ${res.status}`)
        setSending(false)
        return
      }
      // Surface email delivery state to the sender — Day 1 trust ask.
      if ((json.emailed ?? 0) === 0) {
        setError(`Message saved, but email could not be delivered${json.skipped ? ' (no email on file)' : ''}.`)
      } else {
        setSuccess(true)
        setBody('')
      }
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Send failed')
    } finally {
      setSending(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="rounded-3xl border border-[#243652] bg-gradient-to-b from-[#132238] to-[#0d1726] p-4 shadow-[0_18px_50px_-24px_rgba(0,0,0,0.9)] sm:p-5 space-y-3" data-testid="thread-reply-form">
      <label className="block">
        <span className="text-[10px] uppercase tracking-[0.12em] font-bold text-[#8c9ab0]">
          Reply to {recipientName}
        </span>
        <textarea
          value={body}
          onChange={e => setBody(e.target.value)}
          required
          rows={4}
          placeholder={`Write your reply to ${recipientName}…`}
          className="mt-2 w-full rounded-[11px] border border-[#293b58] bg-[#0b1524] px-3.5 py-2.5 text-sm text-white placeholder-white/40 focus:border-[#4ecde6]/60 focus:outline-none focus:ring-2 focus:ring-[#4ecde6]/20"
        />
      </label>
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="text-[12px] text-[#8c9ab0]">
          Your reply is delivered both in-app and by email.
        </div>
        <button
          type="submit"
          disabled={sending || !body.trim()}
          className="inline-flex h-[42px] items-center justify-center rounded-[11px] bg-[#4ecde6] px-[18px] text-sm font-semibold text-[#04141a] transition-colors hover:bg-[#8fe3f2] disabled:opacity-40"
        >
          {sending ? 'Sending…' : 'Send reply'}
        </button>
      </div>
      {error && <p className="text-xs text-rose-300">{error}</p>}
      {success && <p className="text-xs text-[#7fd4ab]">Reply sent.</p>}
    </form>
  )
}
