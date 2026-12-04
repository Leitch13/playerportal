'use client'

// Parent side of camp extras (4 Dec 2026): tick early drop-off / stay later, see what it adds.
// Display only: the checkout route works the price out again (src/lib/camp-extras.ts).

import { campExtrasOffered, campExtrasCharge, earlyDropoffLabel, latePickupLabel, type CampExtrasFields } from '@/lib/camp-extras'

export type ExtrasChoice = { early: boolean; late: boolean }

export function extrasTotal(camp: CampExtrasFields, choice: ExtrasChoice, dayCount: number): number {
  return campExtrasCharge(camp, choice, dayCount).amount
}

export default function CampExtrasPicker({
  camp,
  dayCount,
  value,
  onChange,
  primaryColor,
}: {
  camp: CampExtrasFields
  dayCount: number
  value: ExtrasChoice
  onChange: (next: ExtrasChoice) => void
  primaryColor: string
}) {
  const offered = campExtrasOffered(camp)
  if (!offered.early && !offered.late) return null
  const days = Math.max(0, Math.floor(dayCount))
  const money = (n: number) => `£${n % 1 === 0 ? n.toFixed(0) : n.toFixed(2)}`

  const tile = (on: boolean, label: string, price: number, toggle: () => void, testId: string) => (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={on}
      data-testid={testId}
      className={`w-full flex items-center justify-between gap-3 rounded-xl px-4 py-3 text-left text-sm transition-all border ${
        on ? 'text-white' : 'border-white/[0.12] text-white/70 hover:text-white hover:border-white/25'
      }`}
      style={on ? { borderColor: primaryColor, backgroundColor: `${primaryColor}1a` } : undefined}
    >
      <span className="flex items-center gap-2.5">
        <span
          className="inline-flex h-4 w-4 items-center justify-center rounded border text-[10px] font-bold"
          style={on ? { backgroundColor: primaryColor, borderColor: primaryColor, color: '#0a0a0a' } : { borderColor: 'rgba(255,255,255,0.3)' }}
          aria-hidden="true"
        >
          {on ? '✓' : ''}
        </span>
        {label}
      </span>
      <span className="shrink-0 text-xs text-white/60">+{money(price)} a day</span>
    </button>
  )

  const earlyCost = offered.early && value.early ? offered.early.price * days : 0
  const lateCost = offered.late && value.late ? offered.late.price * days : 0

  return (
    <div className="space-y-2" data-feature="camp-extras-picker">
      <p className="text-sm font-medium text-white">Need extra time?</p>
      {offered.early && tile(value.early, earlyDropoffLabel(offered.early.time), offered.early.price, () => onChange({ ...value, early: !value.early }), 'extra-early')}
      {offered.late && tile(value.late, latePickupLabel(offered.late.time), offered.late.price, () => onChange({ ...value, late: !value.late }), 'extra-late')}
      {(earlyCost > 0 || lateCost > 0) && days > 0 && (
        <div className="text-xs text-white/60 space-y-0.5 pt-1">
          {earlyCost > 0 && <p>Early drop-off × {days} day{days === 1 ? '' : 's'}: {money(earlyCost)}</p>}
          {lateCost > 0 && <p>Stay later × {days} day{days === 1 ? '' : 's'}: {money(lateCost)}</p>}
        </div>
      )}
    </div>
  )
}
