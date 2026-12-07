/**
 * Analytics charts, Dec 2026 premium look. Drawn in HTML + CSS (not a scaled SVG)
 * so labels stay a readable size on a phone. One accent: cyan #4ecde6.
 * Faint grid lines, a labelled value axis that starts at 0, and the axis top is a
 * round number above the highest value, so every bar and point matches its axis.
 */

const CYAN = '#4ecde6'

/** Round axis top + 4 even steps that cover `max`. */
function niceAxis(max: number): number[] {
  if (!(max > 0)) return [0, 1, 2, 3, 4]
  const rough = max / 4
  const mag = Math.pow(10, Math.floor(Math.log10(rough)))
  const step = (mag >= 10 ? [1, 2, 2.5, 5, 10] : [1, 2, 5, 10]).map((m) => m * mag).find((s) => s * 4 >= max && s >= rough) || 10 * mag
  const clean = step < 1 ? 1 : step
  return [0, 1, 2, 3, 4].map((i) => i * clean)
}

function short(n: number): string {
  if (n >= 1_000_000) return `${+(n / 1_000_000).toFixed(1)}m`
  if (n >= 10_000) return `${Math.round(n / 1000)}k`
  if (n >= 1000) return `${+(n / 1000).toFixed(1)}k`
  return n.toLocaleString('en-GB')
}

type Point = { label: string; value: number }

function Axis({ ticks, prefix, height }: { ticks: number[]; prefix: string; height: number }) {
  return (
    <div className="relative w-10 shrink-0" style={{ height }}>
      {ticks.map((t, i) => (
        <span key={t} className="absolute right-2 -translate-y-1/2 text-[11px] tabular-nums text-[#8c9ab0]" style={{ top: `${100 - (i / (ticks.length - 1)) * 100}%` }}>
          {prefix}{short(t)}
        </span>
      ))}
    </div>
  )
}

function Grid({ ticks }: { ticks: number[] }) {
  return (
    <>
      {ticks.map((t, i) => (
        <div key={t} className={`pointer-events-none absolute inset-x-0 border-t ${i === 0 ? 'border-white/[0.12]' : 'border-dashed border-white/[0.05]'}`} style={{ top: `${100 - (i / (ticks.length - 1)) * 100}%` }} />
      ))}
    </>
  )
}

/** Vertical bars, one per label. Value shown above each bar. */
export function ColumnChart({ data, prefix = '', height = 200, emptyText = 'No data yet.' }: { data: Point[]; prefix?: string; height?: number; emptyText?: string }) {
  if (data.length === 0) return <p className="text-sm text-[#8c9ab0]">{emptyText}</p>
  const ticks = niceAxis(Math.max(...data.map((d) => d.value), 0))
  const top = ticks[ticks.length - 1]
  const best = Math.max(...data.map((d) => d.value))
  return (
    <div className="w-full">
      <div className="flex">
        <Axis ticks={ticks} prefix={prefix} height={height} />
        <div className="relative min-w-0 flex-1" style={{ height }}>
          <Grid ticks={ticks} />
          <div className="absolute inset-0 flex items-end gap-1.5 px-1 sm:gap-3 sm:px-2">
            {data.map((d) => {
              const pct = top > 0 ? (d.value / top) * 100 : 0
              return (
                <div key={d.label} className="group relative flex h-full min-w-0 flex-1 flex-col justify-end" title={`${d.label}: ${prefix}${d.value.toLocaleString('en-GB')}`}>
                  <span className="mb-1 block truncate text-center text-[10.5px] font-semibold tabular-nums text-[#c4cfdf] sm:text-[11.5px]">{d.value > 0 ? `${prefix}${short(d.value)}` : ''}</span>
                  <div
                    className="w-full rounded-t-[6px] transition-opacity group-hover:opacity-100"
                    style={{ height: `${pct}%`, minHeight: d.value > 0 ? 2 : 0, background: `linear-gradient(to top, ${CYAN}99, ${CYAN})`, opacity: d.value === best && best > 0 ? 1 : 0.7 }}
                  />
                </div>
              )
            })}
          </div>
        </div>
      </div>
      <div className="ml-10 flex gap-1.5 px-1 pt-2 sm:gap-3 sm:px-2">
        {data.map((d) => (
          <span key={d.label} className="min-w-0 flex-1 truncate text-center text-[11px] text-[#a9b6ca]">{d.label}</span>
        ))}
      </div>
    </div>
  )
}

/** A line with a soft cyan fill underneath. Dots carry the value on hover. */
export function TrendChart({ data, prefix = '', height = 200, emptyText = 'Not enough data yet.' }: { data: Point[]; prefix?: string; height?: number; emptyText?: string }) {
  if (data.length < 2) return <p className="text-sm text-[#8c9ab0]">{emptyText}</p>
  const ticks = niceAxis(Math.max(...data.map((d) => d.value), 0))
  const top = ticks[ticks.length - 1]
  const n = data.length
  // x in 0..100 with half a slot of room each side so the dots line up with the labels below.
  const xs = data.map((_, i) => ((i + 0.5) / n) * 100)
  const ys = data.map((d) => (top > 0 ? 100 - (d.value / top) * 100 : 100))
  const line = xs.map((x, i) => `${x},${ys[i]}`).join(' ')
  const area = `${xs[0]},100 ${line} ${xs[n - 1]},100`
  return (
    <div className="w-full">
      <div className="flex">
        <Axis ticks={ticks} prefix={prefix} height={height} />
        <div className="relative min-w-0 flex-1" style={{ height }}>
          <Grid ticks={ticks} />
          <svg className="absolute inset-0 h-full w-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
            <defs>
              <linearGradient id="pp-analytics-trend" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={CYAN} stopOpacity={0.28} />
                <stop offset="100%" stopColor={CYAN} stopOpacity={0} />
              </linearGradient>
            </defs>
            <polygon points={area} fill="url(#pp-analytics-trend)" />
            <polyline points={line} fill="none" stroke={CYAN} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          </svg>
          {data.map((d, i) => (
            <div key={d.label} className="group absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${xs[i]}%`, top: `${ys[i]}%` }} title={`${d.label}: ${prefix}${d.value.toLocaleString('en-GB')}`}>
              <span className="block h-3 w-3 rounded-full border-2 border-[#4ecde6] bg-[#0d1726]" />
              <span className={`pointer-events-none absolute bottom-full left-1/2 mb-1.5 -translate-x-1/2 whitespace-nowrap rounded-md bg-[#1b2b44] px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-white ${i === n - 1 ? '' : 'opacity-0 group-hover:opacity-100'}`}>
                {prefix}{d.value.toLocaleString('en-GB')}
              </span>
            </div>
          ))}
        </div>
      </div>
      <div className="ml-10 flex pt-2">
        {data.map((d) => (
          <span key={d.label} className="min-w-0 flex-1 truncate text-center text-[11px] text-[#a9b6ca]">{d.label}</span>
        ))}
      </div>
    </div>
  )
}

/** Horizontal bar with a label and a value on the right. `tone` picks the bar colour. */
export function MeterRow({ label, value, note, pct, tone = 'cyan' }: { label: string; value: string; note?: string; pct: number; tone?: 'cyan' | 'gold' | 'red' | 'green' }) {
  const bar = tone === 'red' ? 'bg-[#ef8a84]' : tone === 'gold' ? 'bg-[#d8a95a]' : tone === 'green' ? 'bg-[#7fd4ab]' : 'bg-[#4ecde6]'
  const text = tone === 'red' ? 'text-[#f3a29d]' : tone === 'gold' ? 'text-[#e2bc7a]' : tone === 'green' ? 'text-[#7fd4ab]' : 'text-white'
  return (
    <div className="min-w-0">
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <span className="min-w-0 truncate text-[13.5px] font-medium text-white">{label}</span>
        <span className="flex shrink-0 items-baseline gap-2">
          {note && <span className="text-[12px] tabular-nums text-[#8c9ab0]">{note}</span>}
          <span className={`font-display text-[13.5px] font-bold tabular-nums ${text}`}>{value}</span>
        </span>
      </div>
      <div className="h-1.5 rounded-full bg-[#1b2b44]">
        <div className={`h-1.5 rounded-full ${bar}`} style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
      </div>
    </div>
  )
}

/** Cyan cell whose strength follows the percentage (one hue, no rainbow). */
export function heatCyan(pct: number): string {
  const a = 0.12 + Math.max(0, Math.min(100, pct)) / 100 * 0.68
  return `rgba(78,205,230,${a.toFixed(2)})`
}

/** Text colour that stays readable on a heatCyan cell. */
export function heatText(pct: number): string {
  return pct >= 60 ? '#04141a' : '#ffffff'
}
