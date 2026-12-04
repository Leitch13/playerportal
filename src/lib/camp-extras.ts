// Camp extras: early drop-off and stay later (4 Dec 2026, John: "go", for 23 Academy).
//
// The academy switches each one on per camp by giving it a time and a price per day.
// A parent ticks it when booking and it goes on the same payment:
//   whole camp  -> price x the camp's days
//   day booking -> price x the days picked
// Same for every academy; a camp with no price set shows nothing new.
// Extras are charged at full price: sibling, early-bird and promo discounts apply to the camp only.

export type CampExtrasFields = {
  early_dropoff_time?: string | null
  early_dropoff_price?: number | string | null
  late_pickup_time?: string | null
  late_pickup_price?: number | string | null
}

export type CampExtra = { time: string; price: number }

function priceOf(v: number | string | null | undefined): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null
}

/** The extras this camp offers. An extra is on only when it has both a time and a price. */
export function campExtrasOffered(camp: CampExtrasFields): { early: CampExtra | null; late: CampExtra | null } {
  const earlyPrice = priceOf(camp.early_dropoff_price)
  const latePrice = priceOf(camp.late_pickup_price)
  const earlyTime = (camp.early_dropoff_time || '').trim()
  const lateTime = (camp.late_pickup_time || '').trim()
  return {
    early: earlyPrice !== null && earlyTime ? { time: earlyTime, price: earlyPrice } : null,
    late: latePrice !== null && lateTime ? { time: lateTime, price: latePrice } : null,
  }
}

/**
 * What the parent asked for, kept only where the camp offers it, and the total in pounds.
 * A tick for an extra the camp doesn't offer is ignored, never charged.
 */
export function campExtrasCharge(
  camp: CampExtrasFields,
  wanted: { early?: unknown; late?: unknown },
  dayCount: number,
): { early: boolean; late: boolean; amount: number } {
  const offered = campExtrasOffered(camp)
  const days = Number.isFinite(dayCount) && dayCount > 0 ? Math.floor(dayCount) : 0
  const early = wanted.early === true && !!offered.early && days > 0
  const late = wanted.late === true && !!offered.late && days > 0
  const pence =
    (early ? Math.round(offered.early!.price * 100) * days : 0) +
    (late ? Math.round(offered.late!.price * 100) * days : 0)
  return { early, late, amount: pence / 100 }
}

/** "08:00" -> "8am", "17:30" -> "5:30pm". Anything else comes back as typed. */
export function formatExtraTime(t: string | null | undefined): string {
  const s = (t || '').trim()
  const m = /^(\d{1,2}):(\d{2})$/.exec(s)
  if (!m) return s
  const h = Number(m[1])
  const min = m[2]
  if (h > 23) return s
  const suffix = h >= 12 ? 'pm' : 'am'
  const h12 = h % 12 === 0 ? 12 : h % 12
  return min === '00' ? `${h12}${suffix}` : `${h12}:${min}${suffix}`
}

export function earlyDropoffLabel(time: string | null | undefined): string {
  return `Early drop-off from ${formatExtraTime(time)}`
}
export function latePickupLabel(time: string | null | undefined): string {
  return `Stay later until ${formatExtraTime(time)}`
}

/** One line for emails and lists: "Early drop-off from 8am · Stay later until 5pm", or null. */
export function bookingExtrasLine(
  camp: CampExtrasFields,
  booking: { early_dropoff?: boolean | null; late_pickup?: boolean | null },
): string | null {
  const parts: string[] = []
  if (booking.early_dropoff) parts.push(earlyDropoffLabel(camp.early_dropoff_time))
  if (booking.late_pickup) parts.push(latePickupLabel(camp.late_pickup_time))
  return parts.length ? parts.join(' · ') : null
}
