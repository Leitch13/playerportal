'use client'

export default function EmailSetup({
  academyName,
  contactEmail,
}: {
  academyName?: string
  contactEmail?: string
}) {
  const senderName = academyName?.trim() || 'Your academy'

  const emailsSent = [
    { title: 'Booking confirmations', desc: 'Sent the moment a parent books a class.' },
    { title: 'Welcome emails', desc: 'Sent when a new parent joins your academy.' },
    { title: 'Payment & renewal reminders', desc: 'Keeps subscriptions on track automatically.' },
    { title: 'Trial reminders & follow-ups', desc: 'Nudges trial parents to sign up.' },
    { title: 'Announcements', desc: 'Whenever you send a message to your families.' },
  ]

  return (
    <div className="relative overflow-hidden rounded-3xl border border-[#243652] bg-gradient-to-b from-[#132238] to-[#0d1726] p-5 shadow-[0_18px_50px_-24px_rgba(0,0,0,0.9)] sm:p-7 space-y-6">
      <div>
        <h2 className="font-display text-xl font-extrabold tracking-[-0.01em] text-white">Email</h2>
        <p className="text-sm text-[#a9b6ca] mt-1">Player Portal sends all your emails for you — nothing to set up.</p>
      </div>

      {/* Active banner */}
      <div className="p-4 rounded-2xl bg-emerald-500/[0.08] border border-emerald-500/25">
        <div className="flex items-center gap-2">
          <div className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
          <p className="font-semibold text-sm text-emerald-300">Email is active</p>
        </div>
        <p className="text-xs text-emerald-200/70 mt-1.5 leading-relaxed">
          Emails to your families are sent as <span className="font-semibold text-emerald-200">{senderName}</span>
          {contactEmail
            ? <> and replies go straight to <span className="font-semibold text-emerald-200">{contactEmail}</span>.</>
            : <>. Add a contact email on the General tab so parent replies reach you directly.</>}
        </p>
      </div>

      {/* What gets sent */}
      <div className="space-y-3">
        <h3 className="font-display font-bold text-[15px] text-white">Sent automatically on your behalf</h3>
        <div className="space-y-2">
          {emailsSent.map((e, i) => (
            <div key={i} className="flex items-start gap-3 p-3 rounded-2xl border border-white/[0.07] bg-[#0b1524]/50">
              <span className="flex-shrink-0 mt-0.5 w-5 h-5 rounded-full bg-emerald-500/15 text-emerald-400 flex items-center justify-center">
                <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth={3} viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                </svg>
              </span>
              <div>
                <p className="text-sm font-medium text-white/90">{e.title}</p>
                <p className="text-xs text-[#a9b6ca] mt-0.5">{e.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      <p className="text-[12px] text-[#8c9ab0] leading-relaxed pt-1">
        Your academy name shows as the sender and parent replies go to your contact email — no Resend account,
        domains or API keys needed. To change the reply-to address, update your contact email on the General tab.
      </p>
    </div>
  )
}
