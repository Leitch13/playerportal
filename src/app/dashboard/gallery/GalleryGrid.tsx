'use client'

import { useState } from 'react'
import { LineIcon } from '../_premium/EmptyState'

interface GalleryPhoto {
  id: string
  title: string
  description: string | null
  photo_url: string
  session_date: string | null
  visible_to_parents: boolean
  created_at: string
  group: unknown
}

export default function GalleryGrid({ photos, isStaff }: { photos: GalleryPhoto[]; isStaff: boolean }) {
  const [selected, setSelected] = useState<GalleryPhoto | null>(null)

  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {photos.map((photo) => (
          <div
            key={photo.id}
            onClick={() => setSelected(photo)}
            className="group cursor-pointer overflow-hidden rounded-3xl border border-[#243652] bg-gradient-to-b from-[#132238] to-[#0d1726] shadow-[0_18px_50px_-24px_rgba(0,0,0,0.9)] transition hover:border-[#4ecde6]/40"
          >
            <div className="aspect-[4/3] relative bg-white/5">
              <img
                src={photo.photo_url}
                alt={photo.title}
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
              />
              {isStaff && !photo.visible_to_parents && (
                <span className="absolute top-2 right-2 px-2 py-0.5 rounded-full text-xs bg-warning/90 text-white font-medium">
                  Hidden
                </span>
              )}
            </div>
            <div className="p-4">
              <p className="truncate text-sm font-semibold text-white">{photo.title}</p>
              <div className="flex flex-wrap gap-2 mt-1">
                {(photo.group as unknown as { name: string })?.name && (
                  <span className="rounded-full border border-[#4ecde6]/25 bg-[#4ecde6]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#4ecde6]">
                    {(photo.group as unknown as { name: string }).name}
                  </span>
                )}
                {photo.session_date && (
                  <span className="text-xs text-white/60">
                    {new Date(photo.session_date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}
                  </span>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Lightbox modal */}
      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          onClick={() => setSelected(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-4xl overflow-auto rounded-3xl border border-[#243652] bg-gradient-to-b from-[#132238] to-[#0d1726] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative">
              <img
                src={selected.photo_url}
                alt={selected.title}
                className="w-full max-h-[70vh] object-contain bg-black"
              />
              <button
                onClick={() => setSelected(null)}
                aria-label="Close"
                className="absolute top-3 right-3 flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-black/60 text-white transition-colors hover:bg-black/80"
              >
                <LineIcon name="close" className="h-4 w-4" strokeWidth={2} />
              </button>
            </div>
            <div className="p-5">
              <h3 className="text-lg font-bold text-white">{selected.title}</h3>
              {selected.description && (
                <p className="text-sm text-white/60 mt-1">{selected.description}</p>
              )}
              <div className="flex flex-wrap gap-2 mt-2">
                {(selected.group as unknown as { name: string })?.name && (
                  <span className="rounded-full border border-[#4ecde6]/25 bg-[#4ecde6]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#4ecde6]">
                    {(selected.group as unknown as { name: string }).name}
                  </span>
                )}
                {selected.session_date && (
                  <span className="text-xs text-white/60">
                    {new Date(selected.session_date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
