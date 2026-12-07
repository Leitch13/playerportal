export default function SettingsLoading() {
  const card = 'rounded-3xl border border-[#243652] bg-gradient-to-b from-[#132238] to-[#0d1726] animate-pulse'
  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="space-y-2">
        <div className="h-8 w-36 bg-white/[0.06] rounded-lg animate-pulse" />
        <div className="h-4 w-72 max-w-full bg-white/[0.04] rounded animate-pulse" />
      </div>

      {/* Summary strip */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {[...Array(4)].map((_, i) => (
          <div key={i} className="h-[104px] rounded-[20px] border border-white/[0.06] bg-[#0f1a2b] animate-pulse" style={{ animationDelay: `${i * 60}ms` }} />
        ))}
      </div>

      <div className="flex flex-col lg:flex-row gap-6">
        {/* Section nav */}
        <div className="flex gap-1.5 overflow-hidden lg:hidden">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="h-9 w-24 shrink-0 rounded-full bg-white/[0.06] animate-pulse" />
          ))}
        </div>
        <div className={`hidden lg:block lg:w-60 shrink-0 p-3 space-y-2 ${card}`}>
          {[...Array(9)].map((_, i) => (
            <div key={i} className="h-8 w-full rounded-[11px] bg-white/[0.04]" />
          ))}
        </div>

        {/* Section card */}
        <div className={`flex-1 min-w-0 p-5 sm:p-7 space-y-6 ${card}`} style={{ animationDelay: '100ms' }}>
          <div className="h-6 w-44 bg-white/[0.06] rounded" />
          <div className="space-y-4">
            {[...Array(5)].map((_, i) => (
              <div key={i} className="space-y-1.5">
                <div className="h-3.5 w-28 bg-white/[0.06] rounded" />
                <div className="h-11 w-full bg-white/[0.04] rounded-[11px]" />
              </div>
            ))}
          </div>
          <div className="h-[42px] w-36 bg-white/[0.06] rounded-[11px]" />
        </div>
      </div>
    </div>
  )
}
