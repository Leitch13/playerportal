export default function MessagesLoading() {
  return (
    <div className="space-y-[22px]">
      {/* Header */}
      <div className="space-y-2">
        <div className="h-8 w-40 bg-white/[0.06] rounded-lg animate-pulse" />
        <div className="h-4 w-80 max-w-full bg-white/[0.04] rounded animate-pulse" />
      </div>

      {/* Summary strip */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {[...Array(4)].map((_, i) => (
          <div key={i} className="h-[104px] rounded-[20px] border border-white/[0.06] bg-[#0f1a2b] animate-pulse" style={{ animationDelay: `${i * 60}ms` }} />
        ))}
      </div>

      {/* New message button */}
      <div className="h-[42px] w-40 rounded-[11px] bg-white/[0.06] animate-pulse" />

      {/* Conversation list */}
      <div className="overflow-hidden rounded-3xl border border-[#243652] bg-gradient-to-b from-[#132238] to-[#0d1726] divide-y divide-white/[0.06] animate-pulse">
        {[...Array(6)].map((_, i) => (
          <div
            key={i}
            className="flex items-center gap-3 p-4 sm:px-5"
            style={{ animationDelay: `${i * 60}ms` }}
          >
            <div className="h-10 w-10 bg-white/[0.06] rounded-full flex-shrink-0" />
            <div className="flex-1 space-y-1.5">
              <div className="h-3.5 w-28 bg-white/[0.06] rounded" />
              <div className="h-2.5 bg-white/[0.04] rounded" style={{ width: `${70 - i * 5}%` }} />
            </div>
            <div className="h-2.5 w-12 bg-white/[0.04] rounded" />
          </div>
        ))}
      </div>
    </div>
  )
}
