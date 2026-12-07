// Plain strings, safe for server pages. A constant exported from a 'use client' file
// reaches a server page as a client reference, not a string: `inputCls + ' x'` there
// rendered the function's source as the class, so those boxes had no style at all.
export const inputCls = 'w-full rounded-lg border border-white/[0.12] bg-[#080e18] px-3 py-2 text-sm text-white placeholder:text-white/30 focus:border-[#4ecde6] focus:outline-none'

// Premium look (Dec 2026), same as the restyled Classes, Camps and Reports pages.
// One accent (cyan #4ecde6), dark gradient cards, a summary strip of stat cells.
export const cardCls = 'rounded-3xl border border-[#243652] bg-gradient-to-b from-[#132238] to-[#0d1726] shadow-[0_18px_40px_rgba(0,0,0,0.32)]'
export const statCardCls = 'flex h-full flex-col gap-2 rounded-3xl border border-[#243652] bg-gradient-to-b from-[#132238] to-[#0d1726] px-5 py-[18px] shadow-[0_18px_40px_rgba(0,0,0,0.32)] transition-colors'
export const statLabelCls = 'text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8c9ab0]'
export const statNumCls = 'font-display text-[28px] font-extrabold leading-none tracking-[-0.02em] tabular-nums sm:text-[32px]'
export const statNoteCls = 'text-[12.5px] leading-snug text-[#a9b6ca]'
export const headingCls = 'font-display text-[17px] font-bold tracking-[-0.01em] text-white'
export const eyebrowCls = 'text-xs font-semibold uppercase tracking-[0.07em] text-[#8c9ab0]'
export const secondaryBtnCls = 'inline-flex items-center justify-center rounded-lg border border-[#293b58] bg-white/[0.06] px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-white hover:bg-white/[0.1] lg:h-10 lg:px-4 lg:text-sm'
