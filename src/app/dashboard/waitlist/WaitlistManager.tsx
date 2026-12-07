'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

interface WaitlistEntry {
  id: string
  position: number
  status: string
  created_at: string
  offered_at: string | null
  expires_at: string | null
  playerName: string
  parentName: string
  parentEmail: string
}

// Dec 2026 premium look: one accent (cyan) plus the quiet green/gold/red the other pages use.
const statusConfig: Record<string, { bg: string; text: string; label: string }> = {
  waiting: { bg: 'border-white/[0.12] bg-white/[0.04]', text: 'text-[#c4cfdf]', label: 'Waiting' },
  offered: { bg: 'border-[#4ecde6]/40 bg-[#4ecde6]/10', text: 'text-[#4ecde6]', label: 'Offered' },
  accepted: { bg: 'border-[#67c79a]/40 bg-[#67c79a]/10', text: 'text-[#7fd4ab]', label: 'Accepted' },
  declined: { bg: 'border-[#d8a95a]/40 bg-[#d8a95a]/10', text: 'text-[#e2bc7a]', label: 'Declined' },
  expired: { bg: 'border-[#ef8a84]/40 bg-[#ef8a84]/10', text: 'text-[#f3a29d]', label: 'Expired' },
}

function CountdownTimer({ expiresAt }: { expiresAt: string }) {
  const [remaining, setRemaining] = useState('')
  const [urgent, setUrgent] = useState(false)

  const calcRemaining = useCallback(() => {
    const diff = new Date(expiresAt).getTime() - Date.now()
    if (diff <= 0) {
      setRemaining('Expired')
      setUrgent(true)
      return
    }
    const hours = Math.floor(diff / 3600000)
    const mins = Math.floor((diff % 3600000) / 60000)
    const secs = Math.floor((diff % 60000) / 1000)
    setRemaining(`${hours}h ${mins}m ${secs}s`)
    setUrgent(hours < 6)
  }, [expiresAt])

  useEffect(() => {
    calcRemaining()
    const interval = setInterval(calcRemaining, 1000)
    return () => clearInterval(interval)
  }, [calcRemaining])

  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${urgent ? 'bg-[#ef8a84]/10 text-[#f3a29d]' : 'bg-[#4ecde6]/10 text-[#4ecde6]'}`}>
      <svg className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden><circle cx="12" cy="12" r="9" /><path strokeLinecap="round" d="M12 7v5l3 2" /></svg>
      {remaining}
    </span>
  )
}

export default function WaitlistManager({ entries, groupId }: { entries: WaitlistEntry[]; groupId: string }) {
  const router = useRouter()
  const [loading, setLoading] = useState<string | null>(null)

  async function handlePromote() {
    setLoading('promote')
    try {
      const res = await fetch('/api/waitlist/promote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ group_id: groupId }),
      })
      if (!res.ok) {
        const data = await res.json()
      }
    } catch {
      // promote failed
    }
    router.refresh()
    setLoading(null)
  }

  async function handleRemove(id: string) {
    setLoading(id)
    const supabase = createClient()
    await supabase.from('waitlist').update({ status: 'cancelled' }).eq('id', id)
    router.refresh()
    setLoading(null)
  }

  function timeAgo(dateStr: string) {
    const diff = Date.now() - new Date(dateStr).getTime()
    const days = Math.floor(diff / 86400000)
    if (days > 0) return `${days}d ago`
    const hours = Math.floor(diff / 3600000)
    if (hours > 0) return `${hours}h ago`
    return 'Just now'
  }

  const hasWaiting = entries.some((e) => e.status === 'waiting')
  const hasOffered = entries.some((e) => e.status === 'offered')

  return (
    <div>
      {/* Active offer banner */}
      {hasOffered && (
        <div className="mx-5 mt-4 mb-1 flex items-center gap-3 rounded-xl border border-[#4ecde6]/25 bg-[#4ecde6]/[0.06] px-4 py-3 sm:mx-6">
          <div className="h-2 w-2 shrink-0 rounded-full bg-[#4ecde6] animate-pulse" />
          <p className="text-[13px] text-[#c4cfdf]">
            A spot is currently being offered. Waiting for response.
          </p>
        </div>
      )}

      {/* Column labels (wide screens) */}
      <div className="hidden grid-cols-[44px_minmax(0,1fr)_minmax(0,1.2fr)_110px_170px_150px] gap-4 px-6 pt-4 pb-2 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8c9ab0] lg:grid">
        <span>#</span><span>Player</span><span>Parent</span><span>Waiting</span><span>Status</span><span className="text-right">Actions</span>
      </div>

      <div>
        {entries.map((e) => {
          const config = statusConfig[e.status] || statusConfig.waiting
          return (
            <div key={e.id} className="grid grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 border-t border-white/[0.05] px-5 py-3.5 first:border-t-0 hover:bg-white/[0.02] sm:px-6 lg:grid-cols-[44px_minmax(0,1fr)_minmax(0,1.2fr)_110px_170px_150px] lg:gap-x-4 lg:first:border-t lg:first:border-white/[0.05]">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#1b2b44] font-display text-[13px] font-bold tabular-nums text-[#c4cfdf]">
                {e.position}
              </span>
              <div className="min-w-0">
                <p className="truncate text-[14.5px] font-semibold text-white">{e.playerName}</p>
                <p className="truncate text-[12.5px] text-[#8c9ab0] lg:hidden">{e.parentName}{e.parentEmail ? ` · ${e.parentEmail}` : ''} · {timeAgo(e.created_at)}</p>
              </div>
              <div className="hidden min-w-0 lg:block">
                <p className="truncate text-[13.5px] font-medium text-[#c4cfdf]">{e.parentName}</p>
                <p className="truncate text-[12px] text-[#8c9ab0]">{e.parentEmail}</p>
              </div>
              <span className="hidden text-[13px] text-[#a9b6ca] lg:block">{timeAgo(e.created_at)}</span>
              <div className="flex flex-col items-end gap-1 lg:items-start">
                <span className={`inline-block rounded-full border px-2.5 py-0.5 text-[11.5px] font-semibold ${config.bg} ${config.text}`}>
                  {config.label}
                </span>
                {e.status === 'offered' && e.expires_at && (
                  <CountdownTimer expiresAt={e.expires_at} />
                )}
              </div>
              <div className="col-span-3 flex justify-end lg:col-span-1">
                {e.status === 'waiting' && (
                  <button
                    onClick={() => handleRemove(e.id)}
                    disabled={loading === e.id}
                    className="inline-flex h-9 items-center rounded-[9px] border border-white/[0.12] px-3 text-[13px] font-medium text-[#f3a29d] transition-colors hover:border-[#ef8a84]/60 disabled:opacity-50"
                  >
                    {loading === e.id ? '...' : 'Remove'}
                  </button>
                )}
                {e.status === 'offered' && (
                  <span className="text-[12.5px] font-medium text-[#4ecde6]">Awaiting response</span>
                )}
              </div>
            </div>
          )
        })}
      </div>

      <div className="flex flex-wrap items-center gap-3 border-t border-white/[0.06] px-5 py-4 sm:px-6">
        <button
          onClick={handlePromote}
          disabled={loading === 'promote' || !hasWaiting}
          className="inline-flex h-11 items-center gap-2 rounded-[11px] bg-[#4ecde6] px-4 text-sm font-semibold text-[#04141a] transition hover:bg-[#7fdcee] disabled:opacity-40"
        >
          <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.2} viewBox="0 0 24 24" aria-hidden><path strokeLinecap="round" strokeLinejoin="round" d="M12 19V5m0 0l-6 6m6-6l6 6" /></svg>
          {loading === 'promote' ? 'Promoting...' : 'Promote Next'}
        </button>
        {!hasWaiting && (
          <span className="text-[12.5px] text-[#8c9ab0]">No one waiting to promote</span>
        )}
      </div>
    </div>
  )
}
