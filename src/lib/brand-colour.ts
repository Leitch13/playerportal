// The booking page is near-black. A brand colour that is itself near-black
// (23 Academy's is #000000, 18 Dec 2026) made "Join Now", the places bars and
// every brand-coloured edge vanish. Below this brightness we use white instead,
// for every academy alike; their saved colour is untouched.
export const DARK_BRAND_FALLBACK = '#ffffff'

/** 0 (black) to 1 (white), perceived brightness of a hex colour; null if it isn't one. */
export function brightness(hex: string): number | null {
  const h = hex.trim().replace('#', '')
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h
  if (!/^[0-9a-f]{6}/i.test(full)) return null
  const n = parseInt(full.slice(0, 6), 16)
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255
}

/** The brand colour to draw on the dark booking page: the academy's own, unless it would disappear. */
export function brandOnDark(hex: string | null | undefined, fallback = '#4ecde6'): string {
  const colour = (hex || '').trim() || fallback
  const b = brightness(colour)
  if (b === null) return fallback
  return b < 0.22 ? DARK_BRAND_FALLBACK : colour
}
