'use client'

// Camp extras on the camp form (4 Dec 2026): early drop-off and stay later.
// Off unless ticked. Priced per day; parents tick them when booking (src/lib/camp-extras.ts).

export type CampExtrasState = {
  earlyOn: boolean
  earlyTime: string
  earlyPrice: string
  lateOn: boolean
  lateTime: string
  latePrice: string
}

export function campExtrasStateFrom(camp?: {
  early_dropoff_time?: string | null
  early_dropoff_price?: number | string | null
  late_pickup_time?: string | null
  late_pickup_price?: number | string | null
} | null): CampExtrasState {
  const has = (v: unknown) => v !== null && v !== undefined && v !== ''
  return {
    earlyOn: !!camp && has(camp.early_dropoff_price) && has(camp.early_dropoff_time),
    earlyTime: camp?.early_dropoff_time || '08:00',
    earlyPrice: camp && has(camp.early_dropoff_price) ? String(camp.early_dropoff_price) : '',
    lateOn: !!camp && has(camp.late_pickup_price) && has(camp.late_pickup_time),
    lateTime: camp?.late_pickup_time || '17:00',
    latePrice: camp && has(camp.late_pickup_price) ? String(camp.late_pickup_price) : '',
  }
}

/** A problem to show before saving, or null. */
export function campExtrasError(s: CampExtrasState): string | null {
  const bad = (p: string) => p.trim() === '' || !Number.isFinite(Number(p)) || Number(p) < 0
  if (s.earlyOn && (!s.earlyTime || bad(s.earlyPrice))) return 'Early drop-off needs a time and a price per day.'
  if (s.lateOn && (!s.lateTime || bad(s.latePrice))) return 'Stay later needs a time and a price per day.'
  return null
}

/** The camps columns to save. Switched off = cleared, so parents no longer see it. */
export function campExtrasPayload(s: CampExtrasState) {
  return {
    early_dropoff_time: s.earlyOn ? s.earlyTime : null,
    early_dropoff_price: s.earlyOn ? Math.round(Number(s.earlyPrice) * 100) / 100 : null,
    late_pickup_time: s.lateOn ? s.lateTime : null,
    late_pickup_price: s.lateOn ? Math.round(Number(s.latePrice) * 100) / 100 : null,
  }
}

const smallInput =
  'w-28 bg-[#142236] border border-[#293b58] rounded-lg px-3 py-1.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-accent/50'

export default function CampExtrasFields({
  value,
  onChange,
  campStartTime,
  campEndTime,
}: {
  value: CampExtrasState
  onChange: (next: CampExtrasState) => void
  campStartTime?: string | null
  campEndTime?: string | null
}) {
  const set = (patch: Partial<CampExtrasState>) => onChange({ ...value, ...patch })
  const err = campExtrasError(value)
  return (
    <div className="mt-4 space-y-3" data-feature="camp-extras">
      <h4 className="text-xs font-semibold text-[#888] uppercase tracking-wider">Early drop-off and stay later</h4>
      <p className="text-xs text-[#888]">Parents tick these when they book and pay for them with the camp. Price is per day.</p>

      <div className="space-y-2">
        <label className="flex items-center gap-2 text-sm cursor-pointer">
          <input type="checkbox" checked={value.earlyOn} onChange={(e) => set({ earlyOn: e.target.checked })} className="rounded border-[#1d2c42]" />
          <span className="text-white">Offer early drop-off</span>
        </label>
        {value.earlyOn && (
          <div className="ml-6 flex flex-wrap gap-4">
            <div>
              <label className="block text-xs text-[#888] mb-1">From{campStartTime ? ` (camp starts ${campStartTime})` : ''}</label>
              <input type="time" value={value.earlyTime} onChange={(e) => set({ earlyTime: e.target.value })} className={smallInput} />
            </div>
            <div>
              <label className="block text-xs text-[#888] mb-1">Price per day (&pound;)</label>
              <input type="number" min="0" step="0.01" value={value.earlyPrice} onChange={(e) => set({ earlyPrice: e.target.value })} placeholder="10" className={smallInput} />
            </div>
          </div>
        )}
      </div>

      <div className="space-y-2">
        <label className="flex items-center gap-2 text-sm cursor-pointer">
          <input type="checkbox" checked={value.lateOn} onChange={(e) => set({ lateOn: e.target.checked })} className="rounded border-[#1d2c42]" />
          <span className="text-white">Offer stay later</span>
        </label>
        {value.lateOn && (
          <div className="ml-6 flex flex-wrap gap-4">
            <div>
              <label className="block text-xs text-[#888] mb-1">Until{campEndTime ? ` (camp ends ${campEndTime})` : ''}</label>
              <input type="time" value={value.lateTime} onChange={(e) => set({ lateTime: e.target.value })} className={smallInput} />
            </div>
            <div>
              <label className="block text-xs text-[#888] mb-1">Price per day (&pound;)</label>
              <input type="number" min="0" step="0.01" value={value.latePrice} onChange={(e) => set({ latePrice: e.target.value })} placeholder="10" className={smallInput} />
            </div>
          </div>
        )}
      </div>

      {err && <p className="text-xs text-amber-400">{err}</p>}
    </div>
  )
}
