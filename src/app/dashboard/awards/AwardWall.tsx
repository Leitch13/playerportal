'use client'

import { useState } from 'react'
import Link from 'next/link'
import PremiumEmptyState, { PremiumCard, LineIcon, type IconName } from '../_premium/EmptyState'

interface Award {
  id: string
  award_type: string
  custom_title?: string | null
  notes?: string | null
  is_public: boolean
  created_at: string
  player: { id: string; first_name: string; last_name: string } | null
  term: { name: string } | null
}

// Line icons, never emoji (premium look, John 13 Oct 2026).
const awardIcons: Record<string, IconName> = {
  player_of_term: 'trophy',
  most_improved: 'trendUp',
  best_attendance: 'calendar',
  coaches_award: 'thumbUp',
  golden_boot: 'bolt',
  team_player: 'users',
  rising_star: 'star',
  custom: 'badge',
}

const awardLabels: Record<string, string> = {
  player_of_term: 'Player of the Term',
  most_improved: 'Most Improved',
  best_attendance: 'Best Attendance',
  coaches_award: "Coach's Award",
  golden_boot: 'Golden Boot',
  team_player: 'Team Player',
  rising_star: 'Rising Star',
  custom: 'Special Award',
}

export default function AwardWall({ awards, orgName }: { awards: Award[]; orgName: string }) {
  const [expanded, setExpanded] = useState<string | null>(null)

  if (!awards || awards.length === 0) {
    return (
      <PremiumEmptyState
        icon="trophy"
        title="No awards yet"
        message="Your child's awards will show here once their coach gives one. Keep training — awards are coming!"
        action={{ href: '/dashboard/awards/leaderboard', label: 'View Leaderboard' }}
        testId="awards-empty"
      />
    )
  }

  return (
    <div className="space-y-6">
      <PremiumCard className="!overflow-visible p-5 sm:p-6">
        <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-white/40">{awards.length} {awards.length === 1 ? 'award' : 'awards'}</p>
        <h2 className="mt-1 text-lg font-bold text-white">Trophy Wall</h2>
        <p className="mb-5 text-sm text-white/50">Tap a trophy to view the full certificate</p>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
          {awards.map((award) => {
            const icon: IconName = awardIcons[award.award_type] || 'trophy'
            const label = award.award_type === 'custom' ? (award.custom_title || 'Special Award') : awardLabels[award.award_type]
            const isExpanded = expanded === award.id

            return (
              <div key={award.id} className="relative">
                <button
                  onClick={() => setExpanded(isExpanded ? null : award.id)}
                  className={`w-full rounded-2xl border border-white/[0.07] bg-white/[0.03] p-4 text-center transition-all duration-200 hover:border-[#4ecde6]/40 active:scale-[0.98] ${isExpanded ? 'border-[#4ecde6]/50 ring-1 ring-[#4ecde6]/40' : ''}`}
                >
                  <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full border border-[#4ecde6]/25 bg-[#4ecde6]/10 text-[#4ecde6] shadow-[0_0_30px_-8px_rgba(78,205,230,0.5)]">
                    <LineIcon name={icon} className="h-6 w-6" />
                  </div>
                  <p className="text-sm font-semibold text-white truncate">{label}</p>
                  <p className="text-xs text-white/50 truncate mt-0.5">
                    {award.player ? `${award.player.first_name} ${award.player.last_name}` : ''}
                  </p>
                  <p className="text-[10px] text-white/35 mt-1">
                    {award.term?.name || new Date(award.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                  </p>
                </button>

                {isExpanded && (
                  <div className="absolute z-10 left-0 right-0 top-full mt-2 rounded-2xl border border-[#243652] bg-gradient-to-b from-[#16273f] to-[#0f1b2d] p-4 shadow-2xl animate-in fade-in slide-in-from-top-2">
                    <div className="mb-3 flex justify-center">
                      <span className="flex h-14 w-14 items-center justify-center rounded-full border border-[#4ecde6]/25 bg-[#4ecde6]/10 text-[#4ecde6]">
                        <LineIcon name={icon} className="h-7 w-7" />
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-white text-center">{label}</h3>
                    <p className="text-sm text-white/60 text-center mt-1">
                      {award.player ? `${award.player.first_name} ${award.player.last_name}` : ''}
                    </p>
                    {award.notes && (
                      <p className="text-xs text-white/40 text-center mt-2 italic">
                        &quot;{award.notes}&quot;
                      </p>
                    )}
                    <p className="text-xs text-white/30 text-center mt-2">
                      {award.term?.name || ''} &middot; {new Date(award.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}
                    </p>
                    <div className="flex gap-2 mt-4">
                      <Link
                        href={`/dashboard/awards/certificate/${award.id}`}
                        className="flex-1 rounded-xl bg-[#4ecde6] py-2 text-center text-xs font-bold text-[#06121f] transition hover:brightness-110"
                      >
                        View Certificate
                      </Link>
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          if (typeof navigator !== 'undefined' && navigator.share) {
                            navigator.share({
                              title: `${label} - ${orgName}`,
                              text: `${award.player?.first_name} won ${label}!`,
                              url: `${window.location.origin}/dashboard/awards/certificate/${award.id}`,
                            }).catch(() => {})
                          } else {
                            navigator.clipboard.writeText(
                              `${window.location.origin}/dashboard/awards/certificate/${award.id}`
                            )
                          }
                        }}
                        className="flex-1 rounded-xl border border-white/[0.14] py-2 text-center text-xs font-semibold text-white/85 transition hover:border-white/30 hover:text-white"
                      >
                        Share
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </PremiumCard>
    </div>
  )
}
