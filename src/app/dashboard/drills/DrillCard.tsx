'use client'

import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { useState } from 'react'

interface Drill {
  id: string
  name: string
  category: string | null
  description: string | null
  duration_minutes: number
  equipment: string | null
  min_players: number
  max_players: number | null
  difficulty: string
  image_url: string | null
  pdf_url?: string | null
  age_group?: string | null
  created_by: string | null
}

const categoryLabels: Record<string, string> = {
  warm_up: 'Warm Up',
  technical: 'Technical',
  tactical: 'Tactical',
  physical: 'Physical',
  game: 'Game',
  cool_down: 'Cool Down',
}

const categoryColors: Record<string, string> = {
  warm_up: 'bg-orange-500/20 text-orange-400',
  technical: 'bg-[#4ecde6]/20 text-[#4ecde6]',
  tactical: 'bg-purple-500/20 text-purple-400',
  physical: 'bg-rose-500/20 text-rose-400',
  game: 'bg-emerald-500/20 text-emerald-400',
  cool_down: 'bg-blue-500/20 text-blue-400',
}

const difficultyDots: Record<string, number> = {
  beginner: 1,
  intermediate: 2,
  advanced: 3,
}

export default function DrillCard({
  drill,
  currentUserId,
  isAdmin = false,
  onEdit,
}: {
  drill: Drill
  currentUserId: string
  isAdmin?: boolean
  onEdit: (drill: Drill) => void
}) {
  const router = useRouter()
  const [deleting, setDeleting] = useState(false)
  const isOwner = drill.created_by === currentUserId
  // Admins look after the whole library, so they can edit or delete any coach's drill.
  const canManage = isOwner || isAdmin
  const [open, setOpen] = useState(false)

  async function handleDelete() {
    if (!confirm('Delete this drill?')) return
    setDeleting(true)
    const supabase = createClient()
    await supabase.from('drills').delete().eq('id', drill.id)
    setDeleting(false)
    router.refresh()
  }

  return (
    <div className="bg-[#0f1a2b] border border-[#1d2c42] rounded-xl p-5 hover:border-[#293b58] hover:bg-[#142236] transition-colors flex flex-col" data-testid="drill-card">
      {drill.image_url && (
        <a href={drill.image_url} target="_blank" rel="noopener noreferrer" className="-mx-5 -mt-5 mb-4 block overflow-hidden rounded-t-xl bg-[#080e18]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={drill.image_url} alt={`${drill.name} diagram`} className="h-40 w-full object-contain" />
        </a>
      )}
      {/* Category badge + difficulty */}
      <div className="flex items-center justify-between mb-3">
        {drill.category && (
          <span
            className={`text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full font-medium ${categoryColors[drill.category] || 'bg-white/10 text-white/50'}`}
          >
            {categoryLabels[drill.category] || drill.category}
          </span>
        )}
        <div className="flex items-center gap-1" title={drill.difficulty}>
          {[1, 2, 3].map((dot) => (
            <span
              key={dot}
              className={`w-2 h-2 rounded-full ${dot <= (difficultyDots[drill.difficulty] || 2) ? 'bg-[#4ecde6]' : 'bg-white/10'}`}
            />
          ))}
        </div>
      </div>

      {/* Name */}
      <h3 className="text-white font-semibold mb-1 line-clamp-1">{drill.name}</h3>

      {/* Description */}
      {drill.description && (
        <p className={`text-sm text-white/60 mb-2 whitespace-pre-line ${open ? '' : 'line-clamp-2'}`}>{drill.description}</p>
      )}
      {open && drill.equipment && (
        <p className="text-sm text-white/60 mb-2"><span className="text-white/40">Equipment: </span>{drill.equipment}</p>
      )}
      <div className="flex flex-wrap items-center gap-2 mb-3">
        {(drill.description || drill.equipment) && (
          <button type="button" onClick={() => setOpen((o) => !o)} className="text-xs font-semibold text-[#4ecde6] hover:underline" aria-expanded={open}>
            {open ? 'Show less' : 'Show full details'}
          </button>
        )}
        {drill.pdf_url && (
          <a href={drill.pdf_url} target="_blank" rel="noopener noreferrer" data-testid="drill-pdf-link" className="inline-flex items-center gap-1.5 rounded-lg border border-[#293b58] px-2.5 py-1 text-xs font-semibold text-white hover:border-[#4ecde6]">
            View PDF
          </a>
        )}
      </div>

      {/* Meta row */}
      <div className="flex items-center gap-4 text-xs text-white/40 mt-auto pt-3 border-t border-[#1d2c42]">
        <span>{drill.duration_minutes} min</span>
        <span>
          {drill.min_players}
          {drill.max_players ? `–${drill.max_players}` : '+'} players
        </span>
        {drill.age_group && <span>{drill.age_group}</span>}
        {drill.equipment && <span className="truncate">{drill.equipment}</span>}
      </div>

      {/* Owner actions */}
      {canManage && (
        <div className="flex items-center gap-3 mt-3 pt-3 border-t border-[#1d2c42]">
          <button
            onClick={() => onEdit(drill)}
            className="text-[#4ecde6] hover:text-[#4ecde6]/80 text-xs transition"
          >
            Edit
          </button>
          <button
            onClick={handleDelete}
            disabled={deleting}
            className="text-rose-400 hover:text-rose-300 text-xs transition disabled:opacity-40"
          >
            {deleting ? 'Deleting...' : 'Delete'}
          </button>
        </div>
      )}
    </div>
  )
}
