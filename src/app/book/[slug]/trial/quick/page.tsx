// Auth-contamination fix — fully public read surface. Use the
// pure-anon client so a logged-in cross-org viewer sees the same trial
// form as an anon viewer. The TrialForm itself handles the anon INSERT
// separately (protected system #5 — untouched).
// See src/lib/supabase/public.ts.
import { createPublicClient } from '@/lib/supabase/public'
import { redirect } from 'next/navigation'
import { headers } from 'next/headers'
import Link from 'next/link'
import TrialForm from './TrialForm'
import { freeTrialsFor } from '@/lib/free-trials'
import { loadClassPlaces, placesDb } from '@/lib/class-places'
import { brandOnDark } from '@/lib/brand-colour'

export default async function QuickTrialPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<{
    class?: string
    utm_source?: string
    utm_medium?: string
    utm_campaign?: string
  }>
}) {
  const { slug } = await params
  const {
    class: preselectedClassId,
    utm_source: utmSource,
    utm_medium: utmMedium,
    utm_campaign: utmCampaign,
  } = await searchParams

  // ─── Sprint 5 — Trial source tracking ───
  // Capture two server-side signals here so the client form receives
  // them as props (impossible to read these on the client because
  // Referer is request-header-only, and ?utm_* params are owned by the
  // server-rendered page).
  const requestHeaders = await headers()
  const refererHeader = requestHeaders.get('referer') || requestHeaders.get('referrer') || null
  const supabase = createPublicClient()

  const { data: org } = await supabase
    .from('organisations')
    .select('id, name, primary_color, description, contact_email, contact_phone, meta_pixel_id')
    .ilike('slug', slug)
    .single()

  if (!org) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#060606] text-white">
        <div className="text-center">
          <h1 className="text-2xl font-bold mb-2">Academy Not Found</h1>
          <p className="text-white/50">This booking page doesn&apos;t exist.</p>
        </div>
      </div>
    )
  }

  // 1 or 2 free sessions per child per class (src/lib/free-trials.ts).
  const freeTrials = await freeTrialsFor(supabase as unknown as Parameters<typeof freeTrialsFor>[0], org.id)

  const { data: allGroups } = await supabase
    .from('training_groups')
    .select('id, name, day_of_week, time_slot, location, age_group, class_type, trial_price, price_per_session, term:terms(start_date)')
    .eq('organisation_id', org.id)
    .eq('is_published', true) // migration 103 — hide unpublished classes
    .order('name')

  // 1-2-1 / 2-1 / intensity are inherently paid sessions — they belong on
  // their own paid-trial flow (or no trial at all), never on the free form.
  const PAID_ONLY_TYPES = ['1-2-1', '2-1', 'intensity']
  const isPaidOnlyType = (g: { class_type?: string | null }) =>
    PAID_ONLY_TYPES.includes((g.class_type as string) || '')

  // If the parent landed here with a specific class preselected, route them to
  // the right place. For paid-only types we also fall back to price_per_session
  // when trial_price isn't explicitly set — so a £30 1-2-1 still routes to
  // the paid trial flow rather than being dumped back on the class page.
  if (preselectedClassId) {
    const preset = (allGroups || []).find(g => g.id === preselectedClassId)
    if (preset) {
      const rawTrial = Number(preset.trial_price ?? 0)
      const sessionPx = Number(preset.price_per_session ?? 0)
      const effectiveTrial = rawTrial > 0 ? rawTrial : isPaidOnlyType(preset) && sessionPx > 0 ? sessionPx : 0
      if (effectiveTrial > 0) {
        redirect(`/book/${slug}/class/${preselectedClassId}/trial/paid`)
      } else if (isPaidOnlyType(preset)) {
        redirect(`/book/${slug}/class/${preselectedClassId}`)
      }
    }
  }

  // Picker only shows classes that genuinely offer a free trial.
  const groups = (allGroups || []).filter(
    g => Number(g.trial_price ?? 0) <= 0 && !isPaidOnlyType(g)
  )

  // No class offers a free trial → this page must not exist for this
  // academy. It used to render "100% Free · Book a Free Trial" with an empty
  // class picker and still accept the booking ("Any available class"), so an
  // academy that prices every trial at £2.50 was advertising free ones and
  // collecting class-less bookings. Send the parent to the class list, where
  // each class shows its real trial price.
  if (groups.length === 0) {
    redirect(`/book/${slug}#classes`)
  }

  // Places per day: a class whose members already fill it has no trial places at all,
  // so it isn't offered (unless the parent came from that class: the form says it's full).
  const today = new Date().toISOString().slice(0, 10)
  const places = await loadClassPlaces(placesDb(), org.id, groups.map((g) => g.id), today, new Date(Date.now() + 130 * 86400000).toISOString().slice(0, 10)).catch(() => new Map())
  const placesFor = (id: string) => {
    const p = places.get(id)
    return p ? { capacity: p.capacity, members: p.members, trials: Object.fromEntries(Object.entries(p.trials).map(([d, l]) => [d, (l as unknown[]).length])) } : null
  }
  const offered = groups.filter((g) => g.id === preselectedClassId || !(places.get(g.id) && places.get(g.id)!.members >= places.get(g.id)!.capacity))
  // Came from a full class's trial link: that class's waiting list is the only option.
  if (preselectedClassId) {
    const p = places.get(preselectedClassId)
    if (p && p.members >= p.capacity) redirect(`/book/${slug}/class/${preselectedClassId}#waitlist`)
  }
  if (offered.length === 0) redirect(`/book/${slug}#classes`)

  const primaryColor = brandOnDark(org.primary_color as string | null)

  return (
    <div className="min-h-screen bg-[#060606] text-white">
      {/* Nav */}
      <nav className="border-b border-white/[0.06] sticky top-0 z-50 backdrop-blur-md bg-[#060606]/80">
        <div className="max-w-lg mx-auto px-4 h-14 flex items-center justify-between">
          <Link
            href={`/book/${slug}`}
            className="flex items-center gap-2 text-white/60 hover:text-white transition-colors text-sm"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
            Back
          </Link>
          <span className="text-sm font-semibold" style={{ color: primaryColor }}>
            {org.name}
          </span>
        </div>
      </nav>

      {/* Compact Hero — extra tight on mobile to keep form above the fold */}
      <div
        className="py-6 sm:py-10 px-4 text-center"
        style={{ background: `linear-gradient(135deg, #060606 0%, ${primaryColor}22 100%)` }}
      >
        <div className="max-w-lg mx-auto">
          <div
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] sm:text-xs font-bold uppercase tracking-wider mb-2.5 sm:mb-4"
            style={{ backgroundColor: `${primaryColor}15`, color: primaryColor, border: `1px solid ${primaryColor}30` }}
          >
            <svg className="w-3 h-3 sm:w-3.5 sm:h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
            100% Free &middot; No commitment
          </div>
          <h1 className="text-xl sm:text-3xl font-extrabold tracking-tight mb-1 sm:mb-2">
            Book a Free Trial
          </h1>
          <p className="text-white/50 text-xs sm:text-sm">
            Try a session with {org.name} &mdash; takes 20 seconds
          </p>
        </div>
      </div>

      {/* Form */}
      <div className="max-w-lg mx-auto px-4 -mt-2 pb-12 sm:pb-16">
        <TrialForm
          metaPixelId={(org as { meta_pixel_id?: string | null }).meta_pixel_id ?? null}
          orgId={org.id}
          freeTrials={freeTrials}
          // When the parent came from a specific class page (?class=...),
          // scope the trial booking to that class only. They're not browsing,
          // they've already chosen — showing all classes again is confusing.
          groups={(offered || [])
            .filter((g) => !preselectedClassId || g.id === preselectedClassId)
            .map((g) => ({
              id: g.id,
              name: g.name,
              day: g.day_of_week,
              time: g.time_slot,
              termStart: ((g as { term?: { start_date?: string | null } | null }).term?.start_date) ?? null,
              location: g.location,
              ageGroup: g.age_group as string | null,
              places: placesFor(g.id),
            }))}
          preselectedGroupId={preselectedClassId || null}
          primaryColor={primaryColor}
          slug={slug}
          academyName={org.name}
          // Sprint 5 — source-tracking signals captured server-side.
          // The client form combines these with a "How did you hear?"
          // dropdown using the priority chain in lib/trial-source-derive.
          utmSource={utmSource ?? null}
          utmMedium={utmMedium ?? null}
          utmCampaign={utmCampaign ?? null}
          referer={refererHeader}
        />
      </div>

      {/* Footer */}
      <footer className="border-t border-white/[0.06] py-6 text-center text-xs text-white/20">
        Powered by Player Portal
      </footer>
    </div>
  )
}
