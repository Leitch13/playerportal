export default function AnalyticsLoading() {
  const card = 'rounded-[18px] border border-white/[0.06] bg-[#0f1a2b] shadow-[0_18px_40px_rgba(0,0,0,0.32)] animate-pulse'
  return (
    <div className="bg-[#080e18] -m-6 lg:-m-8 p-4 sm:p-6 lg:p-8 min-h-screen text-white space-y-[22px]">
      {/* Header */}
      <div className="space-y-2">
        <div className="h-8 w-40 rounded-lg bg-[#0f1a2b] animate-pulse" />
        <div className="h-4 w-56 rounded bg-[#0f1a2b] animate-pulse" />
      </div>

      {/* Summary strip */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {[...Array(4)].map((_, i) => (
          <div key={i} className={`${card} space-y-3 px-5 py-[18px]`} style={{ animationDelay: `${i * 100}ms` }}>
            <div className="h-2.5 w-20 rounded bg-white/[0.06]" />
            <div className="h-7 w-16 rounded bg-white/[0.06]" />
            <div className="h-3 w-24 rounded bg-white/[0.04]" />
          </div>
        ))}
      </div>

      {/* Recurring revenue */}
      <div className="h-40 rounded-3xl border border-[#243652] bg-gradient-to-b from-[#132238] to-[#0d1726] animate-pulse" />

      {/* Charts row */}
      <div className="grid grid-cols-1 gap-[22px] lg:grid-cols-2">
        {[0, 1].map((i) => (
          <div key={i} className={`${card} p-6`} style={{ animationDelay: `${200 + i * 100}ms` }}>
            <div className="mb-5 h-5 w-40 rounded bg-white/[0.06]" />
            <div className="h-48 rounded-lg bg-white/[0.04]" />
          </div>
        ))}
      </div>

      <div className={`${card} p-6`} style={{ animationDelay: '400ms' }}>
        <div className="mb-5 h-5 w-44 rounded bg-white/[0.06]" />
        <div className="h-40 rounded-lg bg-white/[0.04]" />
      </div>
    </div>
  )
}
