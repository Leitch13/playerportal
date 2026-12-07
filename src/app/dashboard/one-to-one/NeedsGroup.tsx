'use client'

import { useState } from 'react'

/**
 * One group on 1-2-1s → Needs you: a plain-English summary, any group action
 * (e.g. Resend all), then the rows — the first few shown, the rest behind
 * "Show all". John, 17 Oct 2026: the list "looks overload".
 */
export function NeedsGroup({ title, sub, actions, rows, show = 4, testId }: {
  title: string; sub?: string; actions?: React.ReactNode; rows: React.ReactNode[]; show?: number; testId?: string
}) {
  const [all, setAll] = useState(false)
  const visible = all ? rows : rows.slice(0, show)
  return (
    <div className="border-b border-white/[0.06] px-5 py-5 last:border-0" data-testid={testId}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-display text-[15.5px] font-bold text-white">{title}</h3>
          {sub && <p className="mt-0.5 text-[13px] text-[#a9b6ca]">{sub}</p>}
        </div>
        {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
      </div>
      <ul className="mt-3 divide-y divide-white/[0.06] rounded-2xl border border-white/[0.06] bg-[#0b1422]/70">
        {visible.map((r, i) => <li key={i} className="px-4 py-3">{r}</li>)}
      </ul>
      {rows.length > show && (
        <button type="button" onClick={() => setAll((v) => !v)} className="mt-3 text-[13px] font-semibold text-[#4ecde6] hover:text-[#8fe3f2]" data-testid="needs-show-all">
          {all ? 'Show fewer' : `Show all ${rows.length}`}
        </button>
      )}
    </div>
  )
}
