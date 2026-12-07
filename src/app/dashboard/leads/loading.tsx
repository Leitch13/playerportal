export default function LeadsLoading() {
  return (
    <div className="bg-[#080e18] -m-6 lg:-m-8 p-4 sm:p-6 lg:p-8 min-h-screen text-white space-y-[22px]">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-2">
          <div className="h-8 w-48 rounded-lg bg-[#0f1a2b] animate-pulse" />
          <div className="h-4 w-64 rounded bg-[#0f1a2b] animate-pulse" />
        </div>
        <div className="h-11 w-32 rounded-[11px] bg-[#0f1a2b] animate-pulse" />
      </div>

      {/* Summary strip */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {[...Array(4)].map((_, i) => (
          <div key={i} className="space-y-3 rounded-[18px] border border-white/[0.06] bg-[#0f1a2b] px-5 py-[18px] animate-pulse" style={{ animationDelay: `${i * 100}ms` }}>
            <div className="h-2.5 w-20 rounded bg-white/[0.06]" />
            <div className="h-7 w-14 rounded bg-white/[0.06]" />
            <div className="h-3 w-24 rounded bg-white/[0.04]" />
          </div>
        ))}
      </div>

      {/* Pipeline columns */}
      <div className="flex gap-3 overflow-hidden">
        {['New', 'Contacted', 'Trial', 'Converted'].map((_, i) => (
          <div
            key={i}
            className="w-[272px] shrink-0 space-y-2.5 rounded-[18px] border border-white/[0.06] bg-[#0b1524]/70 p-2.5 animate-pulse"
            style={{ animationDelay: `${i * 100}ms` }}
          >
            <div className="flex items-center justify-between px-1.5 pt-1">
              <div className="h-4 w-24 rounded bg-white/[0.06]" />
              <div className="h-5 w-7 rounded-full bg-white/[0.06]" />
            </div>
            {[...Array(3 - Math.floor(i / 2))].map((_, j) => (
              <div key={j} className="space-y-2 rounded-[14px] border border-white/[0.06] bg-[#0f1a2b] p-3">
                <div className="h-4 w-28 rounded bg-white/[0.06]" />
                <div className="h-3 w-36 rounded bg-white/[0.04]" />
                <div className="h-3 w-20 rounded bg-white/[0.04]" />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}
