// Premium dark look for academy list/form pages (Dec 2026, round 3: Contacts,
// Migration Wizard, Migrate a member). Same tokens as the restyled Leads and
// Plans pages: page ground #080e18, surface #0f1a2b, hairline white/[0.06–0.08],
// one cyan accent #4ecde6, soft depth instead of heavy boxes.
// Plain strings (no 'use client'), so they are safe in server and client files.

export const pageTitleCls = 'font-display text-[28px] font-extrabold tracking-[-0.02em] text-white sm:text-[32px]'
export const pageSubCls = 'mt-1 max-w-2xl text-sm leading-relaxed text-[#a9b6ca]'

export const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4ecde6]/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[#080e18]'

/** Main surface: hairline border, soft shadow. */
export const surfaceCls =
  'rounded-[18px] border border-white/[0.07] bg-[#0f1a2b] shadow-[0_1px_0_rgba(255,255,255,0.03)_inset,0_18px_40px_-18px_rgba(0,0,0,0.6)]'
/** Header row inside a surface (title + actions), divided from the body. */
export const surfaceHeadCls = 'flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] px-5 py-4 sm:px-6'
export const surfaceTitleCls = 'font-display text-[15px] font-bold tracking-[-0.01em] text-white'

/** Summary tiles. */
export const tileCls =
  'flex min-w-0 flex-col gap-2 rounded-[18px] border border-white/[0.07] bg-[#0f1a2b] px-5 py-[18px] shadow-[0_1px_0_rgba(255,255,255,0.03)_inset,0_18px_40px_-18px_rgba(0,0,0,0.6)]'
export const tileLabelCls = 'text-[10px] font-semibold uppercase tracking-[0.1em] text-[#8c9ab0]'
export const tileValueCls = 'font-display text-[28px] font-extrabold leading-none tracking-[-0.02em] tabular-nums sm:text-[30px]'
export const tileNoteCls = 'text-[12.5px] text-[#8c9ab0]'

export const eyebrowCls = 'text-[10px] font-semibold uppercase tracking-[0.1em] text-[#8c9ab0]'

/** Buttons. */
export const primaryBtnCls =
  `inline-flex h-11 items-center justify-center gap-2 rounded-[11px] bg-[#4ecde6] px-5 text-sm font-semibold text-[#04141a] transition hover:bg-[#7fdcee] disabled:cursor-not-allowed disabled:opacity-40 ${focusRing}`
export const secondaryBtnCls =
  `inline-flex h-11 items-center justify-center gap-2 rounded-[11px] border border-white/[0.12] px-4 text-sm font-medium text-white transition-colors hover:border-[#4ecde6]/60 hover:bg-white/[0.03] disabled:cursor-not-allowed disabled:opacity-40 ${focusRing}`

/** Form controls. */
export const inputCls =
  'w-full rounded-[11px] border border-white/[0.1] bg-[#0b1422] px-3.5 py-2.5 text-sm text-white placeholder:text-white/35 transition-colors hover:border-white/[0.18] focus:border-[#4ecde6]/70 focus:outline-none focus:ring-2 focus:ring-[#4ecde6]/20'
export const labelCls = 'mb-1.5 block text-[13px] font-medium text-[#c4cfdf]'

/** Small status pills. */
export const pillBase = 'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-semibold'
export const pillGreen = 'border-[#67c79a]/30 bg-[#67c79a]/10 text-[#8fd9b4]'
export const pillCyan = 'border-[#4ecde6]/30 bg-[#4ecde6]/10 text-[#86def0]'
export const pillGold = 'border-[#d8a95a]/30 bg-[#d8a95a]/10 text-[#e2bc7a]'
export const pillGrey = 'border-white/[0.1] bg-white/[0.04] text-[#a9b6ca]'
export const pillRed = 'border-[#e0736d]/30 bg-[#e0736d]/10 text-[#f3a29d]'

/** Table chrome. */
export const thCls = 'px-4 py-2.5 text-left text-[10px] font-semibold uppercase tracking-[0.1em] text-[#8c9ab0]'
export const tdCls = 'px-4 py-2.5 text-sm text-[#c4cfdf]'
