/**
 * /dashboard/messages — Day 1 rewrite.
 *
 * Before today, this page queried the unused `conversations` +
 * `conversation_messages` tables (0 production rows) which meant the
 * Messages page rendered EMPTY even when the academy owner had sent
 * messages — those messages went to the legacy `messages` table which
 * was the silent active surface.
 *
 * After today, the page reads the SAME `messages` table the rest of
 * the app writes to (NewMessage, BulkMessageForm, SendMessageForm,
 * ParentReplyForm — all now route through /api/messages/send). What
 * the academy sent is what the academy sees.
 *
 * Behaviour:
 *   • Threads grouped by `thread_id` (or the message id when null)
 *   • Sender + recipient profile resolved per thread
 *   • Unread counts use `read=false` for messages where current user is recipient
 *   • Empty state is accurate ("No messages yet")
 *   • BulkMessageForm continues to mount at the top when `?recipients=`
 *     is present (Phase 2.3b deep-link contract preserved)
 *
 * Out of scope today: the conversation system's threaded reply UX
 * (MessagingHub). MessagingHub.tsx is left in place for archaeology
 * but is no longer imported.
 */
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { requireFeature } from '@/lib/features'
import type { UserRole } from '@/lib/types'
import BulkMessageForm from './BulkMessageForm'
import MessagesList from './MessagesList'
import ComposeButton from './ComposeButton'
import { deriveThreads, type MessageRow, type ProfileLite } from '@/lib/messages-derive'
import { validateRecipientsParam } from '@/lib/recipients-validate'

export default async function MessagesPage({
  searchParams,
}: {
  searchParams?: Promise<{ recipients?: string; to?: string }>
}) {
  const params = (await searchParams) || {}
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/signin')
  await requireFeature('messaging')

  const { data: profile } = await supabase
    .from('profiles')
    .select('role, organisation_id, full_name')
    .eq('id', user.id)
    .single()

  const role = (profile?.role || 'parent') as UserRole
  const orgId = profile?.organisation_id || ''

  // ── 1. Pull the user's messages (sent OR received) for this org. ──
  // The org-scoping defence-in-depth + the sender/recipient OR clause
  // together ensure cross-tenant data cannot leak even if RLS were
  // misconfigured.
  // Day 1: Select legacy columns + optional delivery columns. PostgREST
  // returns NULL for columns that don't exist yet (pre-migration-074),
  // so the page still renders cleanly during the rollout window.
  const { data: msgs, error: msgsError } = await supabase
    .from('messages')
    .select('id, thread_id, sender_id, recipient_id, subject, body, read, created_at, channel, delivery_status, delivery_failure_reason')
    .eq('organisation_id', orgId)
    .or(`sender_id.eq.${user.id},recipient_id.eq.${user.id}`)
    .order('created_at', { ascending: false })

  // If delivery columns don't exist (migration not applied yet), the SELECT
  // above will fail with 42703. Fall back to legacy-only select.
  let rows: MessageRow[]
  if (msgsError && msgsError.code === '42703') {
    const fallback = await supabase
      .from('messages')
      .select('id, thread_id, sender_id, recipient_id, subject, body, read, created_at')
      .eq('organisation_id', orgId)
      .or(`sender_id.eq.${user.id},recipient_id.eq.${user.id}`)
      .order('created_at', { ascending: false })
    rows = (fallback.data || []) as unknown as MessageRow[]
  } else {
    rows = (msgs || []) as unknown as MessageRow[]
  }

  // ── 2. Resolve every participant profile once. ──
  const userIds = new Set<string>()
  for (const m of rows) {
    userIds.add(m.sender_id)
    userIds.add(m.recipient_id)
  }
  let profileMap = new Map<string, ProfileLite>()
  if (userIds.size > 0) {
    const { data: profs } = await supabase
      .from('profiles')
      .select('id, full_name, role')
      .in('id', [...userIds])
    for (const p of (profs || [])) {
      profileMap.set(p.id as string, { id: p.id as string, full_name: (p as { full_name?: string | null }).full_name ?? null, role: (p as { role?: string | null }).role ?? null })
    }
  }

  // ── 3. Group by thread_id (or message id when null). ──
  // Pure derive — testable in isolation, see scripts/_unit_tests_messages_derive.mjs
  const threads = deriveThreads(rows, profileMap, user.id)

  // ── 4. Build the recipient allow-list for the deep-link `?recipients=` cohort. ──
  let recipients: { id: string; full_name: string; role: string }[] = []
  if (role === 'parent') {
    const { data } = await supabase
      .from('profiles')
      .select('id, full_name, role')
      .eq('organisation_id', orgId)
      .in('role', ['coach', 'admin'])
      .order('full_name')
    recipients = (data || []) as typeof recipients
  } else if (role === 'coach') {
    const { data } = await supabase
      .from('profiles')
      .select('id, full_name, role')
      .eq('organisation_id', orgId)
      .in('role', ['parent', 'coach', 'admin'])
      .neq('id', user.id)
      .order('full_name')
    recipients = (data || []) as typeof recipients
  } else {
    const { data } = await supabase
      .from('profiles')
      .select('id, full_name, role')
      .eq('organisation_id', orgId)
      .neq('id', user.id)
      .order('full_name')
    recipients = (data || []) as typeof recipients
  }

  const validation = validateRecipientsParam(params.recipients, recipients)
  const showBulkPanel = validation.ids.length > 0

  // Single-recipient deep-link (?to=<id>) — only honoured when the id is
  // present in the caller's allowed recipient set (blocks cross-org /
  // tampered ids). Silently coerces to '' when invalid so ComposeButton
  // opens with an empty dropdown, matching the no-param behaviour.
  const preSelectedRecipientId =
    typeof params.to === 'string' && recipients.some(r => r.id === params.to)
      ? params.to
      : ''

  // Dec 2026 premium look — numbers counted from the messages already loaded above; nothing new is fetched.
  const isParent = role === 'parent'
  const unreadTotal = threads.reduce((n, t) => n + t.unreadCount, 0)
  const sentByYou = rows.filter(m => m.sender_id === user.id).length
  const deliveryProblems = threads.filter(t =>
    t.lastMessage.sender_id === user.id &&
    (t.lastMessage.delivery_status === 'failed' || t.lastMessage.delivery_status === 'skipped'),
  ).length
  const summary: { label: string; value: number; note: string; tone: string }[] = [
    { label: 'Conversations', value: threads.length, note: threads.length === 1 ? 'one thread' : 'threads in total', tone: 'text-white' },
    { label: 'Unread', value: unreadTotal, note: unreadTotal > 0 ? 'waiting for you to read' : 'all caught up', tone: unreadTotal > 0 ? 'text-[#4ecde6]' : 'text-white' },
    { label: 'Sent by you', value: sentByYou, note: 'messages', tone: 'text-white' },
    { label: 'Email problems', value: deliveryProblems, note: deliveryProblems > 0 ? 'last email did not arrive' : 'every email went out', tone: deliveryProblems > 0 ? 'text-[#e2bc7a]' : 'text-white' },
  ].filter(c => !(isParent && c.label === 'Email problems'))

  return (
    <div className="space-y-[22px]">
      <div className="min-w-0">
        <h1 className="font-display text-[28px] font-extrabold tracking-[-0.02em] text-white sm:text-[32px]">Messages</h1>
        <p className="mt-1 text-sm text-[#a9b6ca]">
          {isParent
            ? 'Your messages with the academy. Each one also arrives by email.'
            : 'Each message you send via Player Portal also reaches the parent by email.'}
        </p>
      </div>

      {threads.length > 0 && (
        <section aria-label="Your messages at a glance" className={`grid gap-3 sm:gap-4 ${isParent ? 'grid-cols-3' : 'grid-cols-2 xl:grid-cols-4'}`} data-testid="messages-summary">
          {summary.map(c => (
            <div key={c.label} className="flex min-w-0 flex-col gap-2 rounded-[20px] border border-white/[0.06] bg-[#0f1a2b] p-3.5 shadow-[0_18px_40px_rgba(0,0,0,0.32)] sm:p-5">
              <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#8c9ab0]">{c.label}</p>
              <p className={`font-display text-[28px] font-extrabold leading-none tracking-[-0.02em] tabular-nums sm:text-[30px] ${c.tone}`}>{c.value}</p>
              <p className="text-[12.5px] text-[#8c9ab0]">{c.note}</p>
            </div>
          ))}
        </section>
      )}

      {showBulkPanel ? (
        <BulkMessageForm
          orgId={orgId}
          customRecipientIds={validation.ids}
          customRecipientLabels={validation.labels}
          autoOpen
        />
      ) : (
        <ComposeButton
          recipients={recipients}
          preSelectedRecipientId={preSelectedRecipientId}
          autoOpen={preSelectedRecipientId !== ''}
          viewerIsParent={isParent}
        />
      )}

      <MessagesList currentUserId={user.id} threads={threads} viewerIsParent={isParent} />
    </div>
  )
}
