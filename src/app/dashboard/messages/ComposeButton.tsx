'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

/**
 * ComposeButton — entry point for starting a NEW conversation from
 * /dashboard/messages.
 *
 * • Renders a button at the top of the page; clicking expands an inline
 *   composer (recipient picker + subject + body).
 * • POSTs to /api/messages/send with a fresh threadId (server picks one
 *   when omitted) and redirects to /dashboard/messages/[threadId] on
 *   success so the user immediately lands in the new thread.
 * • Works for every role — the recipient list is supplied by the server
 *   page (admin/coach see parents; parents see staff). Server-side the
 *   API double-checks the recipient is allowed for the sender's role.
 */
export default function ComposeButton({
  recipients,
  preSelectedRecipientId = '',
  autoOpen = false,
  viewerIsParent = false,
}: {
  recipients: { id: string; full_name: string; role: string }[]
  /** When the page received a valid `?to=<id>` deep-link, this pre-fills the
   *  recipient dropdown so the Send button enables as soon as a body is typed.
   *  Server already verified the id is in `recipients` — treat as trusted. */
  preSelectedRecipientId?: string
  /** Auto-expand the composer on mount. Set together with
   *  `preSelectedRecipientId` when the deep-link is honoured. */
  autoOpen?: boolean
  /** Parents get their own wording when there is no one to message. */
  viewerIsParent?: boolean
}) {
  const router = useRouter()
  const [open, setOpen] = useState(autoOpen)
  const [recipientId, setRecipientId] = useState(preSelectedRecipientId)
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (!recipientId || !body.trim()) return
    setSending(true)
    try {
      const res = await fetch('/api/messages/send', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          recipientIds: [recipientId],
          subject: subject.trim() || null,
          body: body.trim(),
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok || !json.ok) {
        setError((json as { error?: string }).error || `HTTP ${res.status}`)
        setSending(false)
        return
      }
      setOpen(false)
      setRecipientId('')
      setSubject('')
      setBody('')
      // Navigate the user straight into the new conversation so they see
      // the message they just sent + the delivery chip.
      if (typeof json.threadId === 'string' && json.threadId) {
        router.push(`/dashboard/messages/${json.threadId}`)
      } else {
        router.refresh()
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Send failed')
    } finally {
      setSending(false)
    }
  }

  if (recipients.length === 0) {
    return (
      <div className="rounded-2xl border border-white/[0.07] bg-[#0f1a2b] px-4 py-3 text-[13px] text-[#a9b6ca]">
        {viewerIsParent
          ? 'There is no one at the academy to message here yet. A New Message button will appear once they are set up.'
          : 'No one to message yet — once you have parents or staff added to your academy, a New Message button will appear here.'}
      </div>
    )
  }

  if (!open) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => setOpen(true)}
          data-testid="compose-open"
          className="inline-flex h-[42px] items-center justify-center gap-2 rounded-[11px] bg-[#4ecde6] px-[18px] text-sm font-semibold text-[#04141a] transition-colors hover:bg-[#8fe3f2] disabled:opacity-40"
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" aria-hidden><path d="M12 5v14M5 12h14" /></svg>
          New Message
        </button>
        <span className="text-[12px] text-[#8c9ab0]">Both the in-app message and an email go out.</span>
      </div>
    )
  }

  return (
    <form onSubmit={handleSubmit} className="relative space-y-4 overflow-hidden rounded-3xl border border-[#243652] bg-gradient-to-b from-[#132238] to-[#0d1726] p-5 shadow-[0_18px_50px_-24px_rgba(0,0,0,0.9)] sm:p-7" data-testid="compose-form">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-xl font-extrabold tracking-[-0.01em] text-white">New message</h2>
        <button type="button" onClick={() => setOpen(false)} className="rounded-[10px] border border-white/[0.12] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:border-[#4ecde6]">Cancel</button>
      </div>
      <label className="block">
        <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#8c9ab0]">To</span>
        <select
          value={recipientId}
          onChange={e => setRecipientId(e.target.value)}
          required
          className="mt-2 w-full rounded-[11px] border border-[#293b58] bg-[#0b1524] px-3.5 py-2.5 text-sm text-white placeholder-white/40 focus:border-[#4ecde6]/60 focus:outline-none focus:ring-2 focus:ring-[#4ecde6]/20"
        >
          <option value="">Select recipient…</option>
          {recipients.map(r => (
            <option key={r.id} value={r.id}>
              {r.full_name} ({r.role})
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#8c9ab0]">Subject (optional)</span>
        <input
          type="text"
          value={subject}
          onChange={e => setSubject(e.target.value)}
          placeholder="e.g. Practice schedule update"
          className="mt-2 w-full rounded-[11px] border border-[#293b58] bg-[#0b1524] px-3.5 py-2.5 text-sm text-white placeholder-white/40 focus:border-[#4ecde6]/60 focus:outline-none focus:ring-2 focus:ring-[#4ecde6]/20"
        />
      </label>
      <label className="block">
        <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#8c9ab0]">Message</span>
        <textarea
          value={body}
          onChange={e => setBody(e.target.value)}
          required
          rows={4}
          placeholder="Write your message…"
          className="mt-2 w-full rounded-[11px] border border-[#293b58] bg-[#0b1524] px-3.5 py-2.5 text-sm text-white placeholder-white/40 focus:border-[#4ecde6]/60 focus:outline-none focus:ring-2 focus:ring-[#4ecde6]/20"
        />
      </label>
      <div className="flex items-center justify-end gap-3">
        <button
          type="submit"
          disabled={sending || !recipientId || !body.trim()}
          className="inline-flex h-[42px] items-center justify-center gap-2 rounded-[11px] bg-[#4ecde6] px-[18px] text-sm font-semibold text-[#04141a] transition-colors hover:bg-[#8fe3f2] disabled:opacity-40"
        >
          {sending ? 'Sending…' : 'Send message'}
        </button>
      </div>
      {error && <p className="text-xs text-rose-300">{error}</p>}
    </form>
  )
}
