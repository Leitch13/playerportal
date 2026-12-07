'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import EmailSetup from './EmailSetup'
import StripeSetup from './StripeSetup'
import PlatformBilling from './PlatformBilling'
import ScoringCategories from './ScoringCategories'
import DataExportButton from '@/components/DataExportButton'
import EmbedCode from './EmbedCode'
import FileUpload from '@/components/FileUpload'

interface OrgData {
  id: string
  name: string
  slug: string
  description: string
  contact_email: string
  contact_phone: string
  location: string
  primary_color: string
  logo_url: string
  hero_image_url: string
  hero_image_mobile_url: string
  hero_video_url: string
  /** null = standard FAQs, [] = hidden, array = the academy's own */
  booking_faqs: { q: string; a: string }[] | null
  google_review_url: string
  meta_pixel_id: string | null
  /** Free trial sessions per child per class: 1 or 2 (migration 129, src/lib/free-trials.ts). Undefined before 129 is applied. */
  free_trial_sessions?: number
  sibling_discount_enabled: boolean
  sibling_discount_percent: number
  quarterly_billing_enabled: boolean
  quarterly_discount_percent: number
  retention_offer_enabled: boolean
  retention_offer_percent: number
  retention_offer_months: number | null
}

interface TeamMember {
  id: string
  name: string
  email: string
  role: string
  joinedAt: string
}

interface UsageData {
  players: number
  coaches: number
  classes: number
}

const TABS = ['General', 'Branding', 'Team', 'Scoring', 'Email', 'Billing', 'Website Embed', 'Data & Backups', 'Danger Zone'] as const
type Tab = typeof TABS[number]

export default function SettingsForm({
  org,
  team,
  usage,
}: {
  org: OrgData | null
  team: TeamMember[]
  usage: UsageData
}) {
  const router = useRouter()
  const [tab, setTab] = useState<Tab>('General')
  const [saving, setSaving] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [form, setForm] = useState<OrgData>(org || {
    id: '', name: '', slug: '', description: '', contact_email: '',
    contact_phone: '', location: '', primary_color: '#4ecde6',
    logo_url: '', hero_image_url: '', hero_image_mobile_url: '', hero_video_url: '', booking_faqs: null, google_review_url: '', meta_pixel_id: null,
    sibling_discount_enabled: false, sibling_discount_percent: 10,
    quarterly_billing_enabled: true, quarterly_discount_percent: 10,
    retention_offer_enabled: true, retention_offer_percent: 50, retention_offer_months: 1,
  })
  const [deleteConfirm, setDeleteConfirm] = useState('')
  const [copied, setCopied] = useState(false)
  const [staffName, setStaffName] = useState('')
  const [staffEmail, setStaffEmail] = useState('')
  const [staffRole, setStaffRole] = useState<'coach' | 'admin'>('coach')
  const [addingStaff, setAddingStaff] = useState(false)

  function showToast(msg: string) {
    setToast(msg)
    setTimeout(() => setToast(null), 3000)
  }

  async function handleSave(fields: Partial<OrgData>) {
    if (!org) return
    setSaving(true)
    const supabase = createClient()
    const { error } = await supabase.from('organisations').update(fields).eq('id', org.id)
    if (error) {
      showToast(`Error: ${error.message}`)
    } else {
      showToast('Settings saved!')
      router.refresh()
    }
    setSaving(false)
  }

  async function handleRemoveMember(id: string) {
    if (!confirm('Remove this team member? They will lose access.')) return
    const supabase = createClient()
    await supabase.from('profiles').update({ organisation_id: null, role: 'parent' }).eq('id', id)
    router.refresh()
    showToast('Member removed')
  }

  async function handleAddStaff(e: React.FormEvent) {
    e.preventDefault()
    if (!staffName.trim() || !staffEmail.trim()) { showToast('Enter a name and email'); return }
    setAddingStaff(true)
    try {
      const res = await fetch('/api/staff/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ full_name: staffName.trim(), email: staffEmail.trim(), role: staffRole }),
      })
      const data = await res.json()
      if (!res.ok) { showToast(data.error || 'Could not add staff member'); setAddingStaff(false); return }
      showToast(
        data.status === 'updated'
          ? `Existing account updated to ${staffRole}`
          : `${staffRole === 'admin' ? 'Admin' : 'Coach'} added — they'll get an email to set their password`
      )
      setStaffName(''); setStaffEmail(''); setStaffRole('coach')
      router.refresh()
    } catch {
      showToast('Something went wrong')
    }
    setAddingStaff(false)
  }

  function copySlug() {
    navigator.clipboard.writeText(`${window.location.origin}/book/${form.slug}`)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const inputClass = 'w-full bg-[#0b1524] border border-[#293b58] rounded-[11px] px-4 py-2.5 text-sm text-white focus:outline-none focus:border-[#4ecde6]/60 focus:ring-2 focus:ring-[#4ecde6]/20 transition-all placeholder:text-white/40'

  return (
    <div className="space-y-6">
      {/* Toast */}
      {toast && (
        <div className="fixed top-4 right-4 z-50 border border-[#4ecde6]/40 bg-[#132238] text-white px-4 py-2.5 rounded-[11px] shadow-[0_18px_40px_rgba(0,0,0,0.45)] text-sm font-medium animate-in fade-in slide-in-from-top-2">
          {toast}
        </div>
      )}

      <div>
        <div className="min-w-0">
          <h1 className="font-display text-[28px] font-extrabold tracking-[-0.02em] text-white sm:text-[32px]">Settings</h1>
          <p className="mt-1 text-sm text-[#a9b6ca]">Manage your academy: details, look, team, emails and money settings</p>
        </div>
      </div>

      {/* Dec 2026 premium look — four numbers about the academy, from the counts already loaded. */}
      <section aria-label="Your academy at a glance" className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4" data-testid="settings-summary">
        {([
          ['Players', usage.players, 'on your books'],
          ['Coaches', usage.coaches, 'with a coach login'],
          ['Classes', usage.classes, 'set up'],
          ['Team', team.length, 'admins and coaches'],
        ] as const).map(([label, value, note]) => (
          <div key={label} className="flex min-w-0 flex-col gap-2 rounded-[20px] border border-white/[0.06] bg-[#0f1a2b] p-4 shadow-[0_18px_40px_rgba(0,0,0,0.32)] sm:p-5">
            <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#8c9ab0]">{label}</p>
            <p className="font-display text-[28px] font-extrabold leading-none tracking-[-0.02em] tabular-nums text-white sm:text-[30px]">{value}</p>
            <p className="text-[12.5px] text-[#8c9ab0]">{note}</p>
          </div>
        ))}
      </section>

      <div className="flex flex-col lg:flex-row gap-6">
        {/* Section nav. On a phone: one row of chips that scrolls inside itself (the page never
            scrolls sideways). On a computer: a card down the left, grouped under short headings. */}
        <nav aria-label="Settings sections" className="min-w-0 shrink-0 lg:w-60">
          <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 lg:hidden">
            {TABS.map(t => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                aria-current={tab === t ? 'page' : undefined}
                className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 py-2 text-[13px] font-semibold transition-colors ${
                  tab === t ? 'border-[#4ecde6] bg-[#4ecde6] text-[#04141a]' : 'border-[#293b58] text-[#a9b6ca] hover:text-white'
                }`}
              >
                <TabIcon name={t} />
                {t}
              </button>
            ))}
          </div>
          <div className="hidden rounded-3xl border border-[#243652] bg-gradient-to-b from-[#132238] to-[#0d1726] p-3 shadow-[0_18px_50px_-24px_rgba(0,0,0,0.9)] lg:sticky lg:top-6 lg:block">
            {TAB_GROUPS.map(g => (
              <div key={g.label} className="py-1.5">
                <p className="px-3 pb-1.5 pt-1 text-[10px] font-bold uppercase tracking-[0.12em] text-[#7d8ba3]">{g.label}</p>
                {g.tabs.map(t => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTab(t)}
                    aria-current={tab === t ? 'page' : undefined}
                    className={`flex w-full items-center gap-2.5 rounded-[11px] px-3 py-2 text-left text-sm font-semibold transition-colors ${
                      tab === t ? 'bg-[#4ecde6]/[0.12] text-[#4ecde6]' : t === 'Danger Zone' ? 'text-[#e8a0a0] hover:bg-white/[0.04]' : 'text-[#c9d3e1] hover:bg-white/[0.04] hover:text-white'
                    }`}
                  >
                    <TabIcon name={t} />
                    {t}
                  </button>
                ))}
              </div>
            ))}
          </div>
        </nav>

        {/* Content */}
        <div className="flex-1 min-w-0 space-y-4">
          <p className="text-[13px] text-[#a9b6ca]">{TAB_BLURB[tab]}</p>
          {tab === 'General' && (
            <div className="relative overflow-hidden rounded-3xl border border-[#243652] bg-gradient-to-b from-[#132238] to-[#0d1726] p-5 shadow-[0_18px_50px_-24px_rgba(0,0,0,0.9)] sm:p-7 space-y-5">
              <h2 className="font-display text-xl font-extrabold tracking-[-0.01em] text-white">General Information</h2>
              <div>
                <label className="text-[13px] font-semibold text-[#c9d3e1] block mb-1.5">Academy Name</label>
                <input className={inputClass} value={form.name} onChange={e => setForm({...form, name: e.target.value})} />
              </div>
              <div>
                <label className="text-[13px] font-semibold text-[#c9d3e1] block mb-1.5">Booking URL (Your Academy ID)</label>
                <div className="flex items-center gap-2">
                  <div className="flex-1 min-w-0 bg-[#0b1524] border border-[#293b58] rounded-[11px] px-4 py-2.5 text-sm text-[#a9b6ca] truncate">
                    /book/<strong className="text-[#4ecde6]">{form.slug}</strong>
                  </div>
                  <button onClick={copySlug} className="px-3 py-2.5 text-xs font-semibold whitespace-nowrap rounded-[10px] border border-white/[0.12] text-white transition-colors hover:border-[#4ecde6]">
                    {copied ? 'Copied' : 'Copy URL'}
                  </button>
                </div>
              </div>
              <div>
                <label className="text-[13px] font-semibold text-[#c9d3e1] block mb-1.5">Description</label>
                <textarea className={inputClass} rows={3} value={form.description} onChange={e => setForm({...form, description: e.target.value})} />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-[13px] font-semibold text-[#c9d3e1] block mb-1.5">Contact Email</label>
                  <input type="email" className={inputClass} value={form.contact_email} onChange={e => setForm({...form, contact_email: e.target.value})} />
                </div>
                <div>
                  <label className="text-[13px] font-semibold text-[#c9d3e1] block mb-1.5">Contact Phone</label>
                  <input type="tel" className={inputClass} value={form.contact_phone} onChange={e => setForm({...form, contact_phone: e.target.value})} />
                </div>
              </div>
              <div>
                <label className="text-[13px] font-semibold text-[#c9d3e1] block mb-1.5">Location</label>
                <input className={inputClass} value={form.location} onChange={e => setForm({...form, location: e.target.value})} placeholder="e.g. Manchester, UK" />
              </div>
              <div>
                <label className="text-[13px] font-semibold text-[#c9d3e1] block mb-1.5">Google Review URL</label>
                <input className={inputClass} value={form.google_review_url} onChange={e => setForm({...form, google_review_url: e.target.value})} placeholder="https://g.page/r/your-academy/review" />
                <p className="text-[12px] leading-relaxed text-[#8c9ab0] mt-1.5">Parents will be directed here after rating their experience positively. Find your link at Google Business Profile.</p>
              </div>
              <div>
                <label className="text-[13px] font-semibold text-[#c9d3e1] block mb-1.5">Meta Pixel ID <span className="text-[#8c9ab0] font-normal">(optional)</span></label>
                <input className={inputClass} value={form.meta_pixel_id || ''} onChange={e => setForm({...form, meta_pixel_id: e.target.value.trim() || null})} placeholder="e.g. 123456789012345" />
                <p className="text-[12px] leading-relaxed text-[#8c9ab0] mt-1.5">Running Facebook or Instagram ads? Paste your Pixel ID from Meta Events Manager and your booking page will report page views, trial bookings and checkouts to YOUR ad account automatically. Consent-gated for GDPR.</p>
              </div>
              {org?.free_trial_sessions !== undefined && (
                <div data-testid="settings-free-trials">
                  <label className="text-[13px] font-semibold text-[#c9d3e1] block mb-1.5">Free trial sessions</label>
                  <select className={inputClass} value={form.free_trial_sessions === 2 ? 2 : 1} onChange={e => setForm({...form, free_trial_sessions: Number(e.target.value)})}>
                    <option value={1}>1 free session per child, per class</option>
                    <option value={2}>2 free sessions per child, per class</option>
                  </select>
                  <p className="text-[12px] leading-relaxed text-[#8c9ab0] mt-1.5">With 2, the trial form asks parents for a second date and both go on the register as trials. Paid trials aren&apos;t affected.</p>
                </div>
              )}
              <button
                onClick={() => handleSave({ name: form.name, description: form.description, contact_email: form.contact_email, contact_phone: form.contact_phone, location: form.location, google_review_url: form.google_review_url, meta_pixel_id: form.meta_pixel_id, ...(org?.free_trial_sessions !== undefined ? { free_trial_sessions: form.free_trial_sessions === 2 ? 2 : 1 } : {}) })}
                disabled={saving}
                className="inline-flex h-[42px] items-center justify-center rounded-[11px] bg-[#4ecde6] px-[18px] text-sm font-semibold text-[#04141a] transition-colors hover:bg-[#8fe3f2] disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          )}

          {tab === 'Branding' && (
            <div className="relative overflow-hidden rounded-3xl border border-[#243652] bg-gradient-to-b from-[#132238] to-[#0d1726] p-5 shadow-[0_18px_50px_-24px_rgba(0,0,0,0.9)] sm:p-7 space-y-5">
              <h2 className="font-display text-xl font-extrabold tracking-[-0.01em] text-white">Branding</h2>
              <div>
                <label className="text-[13px] font-semibold text-[#c9d3e1] block mb-1.5">Primary Colour</label>
                <div className="flex items-center gap-3">
                  <input
                    type="color"
                    value={form.primary_color}
                    onChange={e => setForm({...form, primary_color: e.target.value})}
                    className="w-12 h-12 rounded-xl border border-white/[0.08] cursor-pointer"
                  />
                  <input
                    className={inputClass + ' max-w-[140px]'}
                    value={form.primary_color}
                    onChange={e => setForm({...form, primary_color: e.target.value})}
                    placeholder="#4ecde6"
                  />
                  <div className="flex-1 h-12 rounded-xl" style={{ backgroundColor: form.primary_color }} />
                </div>
              </div>
              <div>
                <label className="text-[13px] font-semibold text-[#c9d3e1] block mb-1.5">Logo</label>
                <FileUpload
                  bucketName="branding"
                  folder="logos"
                  accept="image/png,image/jpeg,image/svg+xml,image/webp"
                  currentUrl={form.logo_url}
                  onUpload={(url) => setForm({ ...form, logo_url: url })}
                />
                <p className="text-[12px] leading-relaxed text-[#8c9ab0] mt-1.5">PNG with a transparent background works best. Max 10MB. Remember to hit Save Branding.</p>
              </div>
              {/* Hero image.
                  This was the only image in the product you could not upload —
                  a "https://..." text box sitting directly beneath a Logo field
                  that takes a dragged file. An academy owner has nowhere to host
                  an image, so the field stayed empty and their booking page
                  never got a hero. Now the same FileUpload control as the logo,
                  with the URL box kept behind a disclosure — both write the same
                  column, so nothing that already works stops working. */}
              <div>
                <label className="text-[13px] font-semibold text-[#c9d3e1] block mb-1.5">Hero Image</label>
                <FileUpload
                  bucketName="branding"
                  folder="heroes"
                  accept="image/png,image/jpeg,image/webp"
                  currentUrl={form.hero_image_url}
                  onUpload={(url) => setForm({ ...form, hero_image_url: url })}
                />
                <p className="text-[12px] leading-relaxed text-[#8c9ab0] mt-1.5">
                  A wide action shot works best &mdash; it sits behind your academy name on your booking page, so keep the subject simple.
                </p>
                {/* The URL box is kept, tucked away. Anyone already using a
                    hosted image keeps working, and it stays available for an
                    academy whose photo lives on their own site. */}
                <details className="mt-2">
                  <summary className="text-[12px] leading-relaxed text-[#8c9ab0] cursor-pointer hover:text-white/60">Or paste a link instead</summary>
                  <input
                    className={inputClass + ' mt-1.5'}
                    value={form.hero_image_url}
                    onChange={e => setForm({ ...form, hero_image_url: e.target.value })}
                    placeholder="https://..."
                  />
                </details>
                <p className="text-[12px] leading-relaxed text-[#8c9ab0] mt-1.5">Remember to hit Save Branding.</p>
              </div>
              {/* Phones crop the hero to a near-square, centred box. A wide
                  banner with the action at its edges (Rosa Sports) shows only
                  its empty middle there. An optional portrait crop fixes that
                  without touching the desktop image; unset, phones keep using
                  the main hero exactly as before. */}
              <div>
                <label className="text-[13px] font-semibold text-[#c9d3e1] block mb-1.5">Hero Image for phones <span className="text-[#8c9ab0] font-normal">(optional)</span></label>
                <FileUpload
                  bucketName="branding"
                  folder="heroes"
                  accept="image/png,image/jpeg,image/webp"
                  currentUrl={form.hero_image_mobile_url}
                  onUpload={(url) => setForm({ ...form, hero_image_mobile_url: url })}
                />
                <p className="text-[12px] leading-relaxed text-[#8c9ab0] mt-1.5">
                  Phones show a tall, narrow slice of the hero, so a wide banner can lose its subject. Upload a portrait crop (roughly 4:5) with the player in the middle. Leave empty to use the main hero.
                </p>
                {form.hero_image_mobile_url && (
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, hero_image_mobile_url: '' })}
                    className="text-[12px] leading-relaxed text-[#8c9ab0] hover:text-white/70 mt-1.5 underline"
                  >
                    Remove phone image
                  </button>
                )}
              </div>
              {/* Banner video (9 Nov 2026, John's go). Optional short clip that
                  plays silently on a loop behind the academy name. The hero
                  photo stays underneath: it shows first, and stays when the
                  video can't play (data saver, slow signal, reduced motion). */}
              <div>
                <label className="text-[13px] font-semibold text-[#c9d3e1] block mb-1.5">Banner video <span className="text-[#8c9ab0] font-normal">(optional)</span></label>
                <FileUpload
                  bucketName="branding"
                  folder="hero-videos"
                  accept="video/mp4,video/quicktime,video/webm"
                  maxMB={20}
                  currentUrl={form.hero_video_url}
                  onUpload={(url) => setForm({ ...form, hero_video_url: url })}
                />
                <p className="text-[12px] leading-relaxed text-[#8c9ab0] mt-1.5">
                  A 10&ndash;20 second clip of a session. It plays silently on a loop behind your academy name. Parents on slow signal or data saver see your hero image instead, so keep one set. Remember to hit Save Branding.
                </p>
                {form.hero_video_url && (
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, hero_video_url: '' })}
                    className="text-[12px] leading-relaxed text-[#8c9ab0] hover:text-white/70 mt-1.5 underline"
                  >
                    Remove video
                  </button>
                )}
              </div>
              {/* Booking-page FAQs. Were five hard-coded questions identical for
                  every academy; Jay Rosa asked to remove or replace them
                  (10 Sep 2026). null = the standard five, [] = section hidden,
                  otherwise the academy's own list in this order. */}
              <div>
                <label className="text-[13px] font-semibold text-[#c9d3e1] block mb-1.5">Booking page FAQs</label>
                {form.booking_faqs === null ? (
                  <div className="rounded-2xl border border-white/[0.07] bg-[#0b1524]/60 p-3.5">
                    <p className="text-xs text-[#a9b6ca] mb-2.5">Your booking page shows the standard five questions (kit, weather, changing sessions, ages, trials).</p>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={() => setForm({ ...form, booking_faqs: [...STANDARD_FAQS] })} className="px-3 py-1.5 text-xs font-semibold rounded-[10px] border border-white/[0.12] text-white transition-colors hover:border-[#4ecde6]">Edit them</button>
                      <button type="button" onClick={() => setForm({ ...form, booking_faqs: [{ q: '', a: '' }] })} className="px-3 py-1.5 text-xs font-semibold rounded-[10px] border border-white/[0.12] text-white transition-colors hover:border-[#4ecde6]">Write my own</button>
                      <button type="button" onClick={() => setForm({ ...form, booking_faqs: [] })} className="px-3 py-1.5 rounded-[10px] text-xs font-semibold text-[#a9b6ca] hover:text-white">Hide FAQs</button>
                    </div>
                  </div>
                ) : form.booking_faqs.length === 0 ? (
                  <div className="rounded-2xl border border-white/[0.07] bg-[#0b1524]/60 p-3.5 flex items-center justify-between gap-3">
                    <p className="text-xs text-[#a9b6ca]">FAQs are hidden on your booking page.</p>
                    <button type="button" onClick={() => setForm({ ...form, booking_faqs: null })} className="px-3 py-1.5 text-xs font-semibold rounded-[10px] border border-white/[0.12] text-white transition-colors hover:border-[#4ecde6] shrink-0">Show standard FAQs</button>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {form.booking_faqs.map((faq, i) => (
                      <div key={i} className="rounded-2xl border border-white/[0.07] bg-[#0b1524]/60 p-3.5 space-y-2">
                        <input
                          className={inputClass}
                          value={faq.q}
                          placeholder="Question"
                          onChange={(e) => setForm({ ...form, booking_faqs: form.booking_faqs!.map((f, j) => (j === i ? { ...f, q: e.target.value } : f)) })}
                        />
                        <textarea
                          className={inputClass + ' min-h-[72px]'}
                          value={faq.a}
                          placeholder="Answer"
                          onChange={(e) => setForm({ ...form, booking_faqs: form.booking_faqs!.map((f, j) => (j === i ? { ...f, a: e.target.value } : f)) })}
                        />
                        <div className="flex gap-3 text-[11px]">
                          {i > 0 && (
                            <button type="button" className="text-[#8c9ab0] hover:text-white/70" onClick={() => { const a = [...form.booking_faqs!]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; setForm({ ...form, booking_faqs: a }) }}>Move up</button>
                          )}
                          <button type="button" className="text-red-300/70 hover:text-red-300" onClick={() => setForm({ ...form, booking_faqs: form.booking_faqs!.filter((_, j) => j !== i) })}>Remove</button>
                        </div>
                      </div>
                    ))}
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={() => setForm({ ...form, booking_faqs: [...form.booking_faqs!, { q: '', a: '' }] })} className="px-3 py-1.5 text-xs font-semibold rounded-[10px] border border-white/[0.12] text-white transition-colors hover:border-[#4ecde6]">Add a question</button>
                      <button type="button" onClick={() => setForm({ ...form, booking_faqs: null })} className="px-3 py-1.5 rounded-[10px] text-xs font-semibold text-[#a9b6ca] hover:text-white">Back to standard</button>
                    </div>
                    <p className="text-[12px] leading-relaxed text-[#8c9ab0]">Blank rows are ignored. Remove every row to hide the section.</p>
                  </div>
                )}
                <p className="text-[12px] leading-relaxed text-[#8c9ab0] mt-1.5">Remember to hit Save Branding.</p>
              </div>
              <button
                onClick={() => handleSave({ primary_color: form.primary_color, logo_url: form.logo_url, hero_image_url: form.hero_image_url, hero_image_mobile_url: form.hero_image_mobile_url, hero_video_url: form.hero_video_url, booking_faqs: form.booking_faqs === null ? null : form.booking_faqs.map(f => ({ q: f.q.trim(), a: f.a.trim() })).filter(f => f.q && f.a) })}
                disabled={saving}
                className="inline-flex h-[42px] items-center justify-center rounded-[11px] bg-[#4ecde6] px-[18px] text-sm font-semibold text-[#04141a] transition-colors hover:bg-[#8fe3f2] disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save Branding'}
              </button>
            </div>
          )}

          {tab === 'Team' && (
            <div className="relative overflow-hidden rounded-3xl border border-[#243652] bg-gradient-to-b from-[#132238] to-[#0d1726] p-5 shadow-[0_18px_50px_-24px_rgba(0,0,0,0.9)] sm:p-7 space-y-5">
              <h2 className="font-display text-xl font-extrabold tracking-[-0.01em] text-white">Team Members</h2>
              <div className="space-y-2">
                {team.map(m => (
                  <div key={m.id} className="flex items-center justify-between p-3 rounded-2xl border border-white/[0.07] bg-[#0b1524]/50 hover:border-[#4ecde6]/25 transition-colors gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="w-9 h-9 shrink-0 rounded-full bg-[#4ecde6]/[0.12] ring-1 ring-[#4ecde6]/40 flex items-center justify-center text-sm font-bold text-[#4ecde6]">
                        {m.name.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-white">{m.name}</p>
                        <p className="truncate text-xs text-[#a9b6ca]">{m.email}</p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold capitalize ${
                        m.role === 'admin' ? 'bg-[#4ecde6]/[0.12] text-[#4ecde6] border border-[#4ecde6]/30' :
                        m.role === 'coach' ? 'bg-white/[0.05] text-[#c9d3e1] border border-white/[0.1]' :
                        'bg-white/[0.05] text-[#a9b6ca]'
                      }`}>
                        {m.role}
                      </span>
                      {m.role !== 'admin' && (
                        <button
                          onClick={() => handleRemoveMember(m.id)}
                          className="text-xs text-[#a9b6ca] hover:text-red-300 transition-colors"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <div className="pt-5 border-t border-white/[0.07] space-y-6">
                <div>
                  <h3 className="font-display font-bold text-[15px] text-white mb-1">Add a Staff Member</h3>
                  <p className="text-xs text-[#a9b6ca] mb-3">Add a coach or admin to your academy. They&apos;ll get an email to set their password and sign in. Admins can manage everything — payments, settings and billing — so only add admins you fully trust.</p>
                  <form onSubmit={handleAddStaff} className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        className={inputClass}
                        placeholder="Full name"
                        value={staffName}
                        onChange={e => setStaffName(e.target.value)}
                      />
                      <input
                        type="email"
                        className={inputClass}
                        placeholder="Email address"
                        value={staffEmail}
                        onChange={e => setStaffEmail(e.target.value)}
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        className={inputClass + ' max-w-[150px]'}
                        value={staffRole}
                        onChange={e => setStaffRole(e.target.value as 'coach' | 'admin')}
                      >
                        <option value="coach">Coach</option>
                        <option value="admin">Admin</option>
                      </select>
                      <button
                        type="submit"
                        disabled={addingStaff}
                        className="inline-flex h-[42px] items-center justify-center rounded-[11px] bg-[#4ecde6] px-[18px] text-sm font-semibold text-[#04141a] transition-colors hover:bg-[#8fe3f2] disabled:opacity-50 whitespace-nowrap"
                      >
                        {addingStaff ? 'Adding…' : 'Add staff member'}
                      </button>
                    </div>
                  </form>
                </div>

                <div>
                  <h3 className="font-display font-bold text-[15px] text-white mb-1">Parent Booking Link</h3>
                  <p className="text-xs text-[#a9b6ca] mb-3">This is the link you give to parents to subscribe their kids to your classes.</p>
                  <div className="flex items-center gap-2">
                    <div className="flex-1 min-w-0 bg-[#0b1524] border border-[#293b58] rounded-[11px] px-4 py-2.5 text-sm text-[#a9b6ca] truncate">
                      /book/{form.slug}
                    </div>
                    <a
                      href={`/book/${form.slug}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-2.5 text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1.5 rounded-[10px] border border-white/[0.12] text-white transition-colors hover:border-[#4ecde6]"
                    >
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M14 5l7 7m0 0l-7 7m7-7H3" />
                      </svg>
                      View
                    </a>
                    <button
                      onClick={() => {
                        navigator.clipboard.writeText(`${window.location.origin}/book/${form.slug}`)
                        showToast('Parent booking link copied!')
                      }}
                      className="px-3 py-2.5 text-xs font-semibold whitespace-nowrap rounded-[10px] border border-white/[0.12] text-white transition-colors hover:border-[#4ecde6]"
                    >
                      Copy Link
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'Scoring' && org && <ScoringCategories orgId={org.id} />}

          {tab === 'Email' && <EmailSetup academyName={form.name} contactEmail={form.contact_email} />}

          {tab === 'Billing' && (
            <div className="space-y-4">
              <PlatformBilling usage={usage} />
              <StripeSetup />

              {/* Sibling Discount */}
              <div className="relative overflow-hidden rounded-3xl border border-[#243652] bg-gradient-to-b from-[#132238] to-[#0d1726] p-5 shadow-[0_18px_50px_-24px_rgba(0,0,0,0.9)] sm:p-7 space-y-5">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h2 className="font-display text-xl font-extrabold tracking-[-0.01em] text-white">Sibling Discount</h2>
                    <p className="text-sm text-[#a9b6ca] mt-1 max-w-lg">
                      Automatically apply a discount when a parent signs up a second (or more) child.
                      The discount is applied to every renewal for as long as the sibling is enrolled.
                    </p>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer flex-shrink-0 mt-1">
                    <input
                      type="checkbox"
                      checked={form.sibling_discount_enabled}
                      onChange={(e) => setForm({ ...form, sibling_discount_enabled: e.target.checked })}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-[#293b58] peer-focus:ring-2 peer-focus:ring-accent/30 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#4ecde6]"></div>
                  </label>
                </div>

                {form.sibling_discount_enabled && (
                  <>
                    <div className="max-w-xs">
                      <label className="block text-[13px] font-semibold text-[#c9d3e1] mb-1.5">Discount percentage</label>
                      <div className="relative">
                        <input
                          type="number"
                          min={1}
                          max={50}
                          step={1}
                          value={form.sibling_discount_percent}
                          onChange={(e) => setForm({ ...form, sibling_discount_percent: Math.max(1, Math.min(50, Number(e.target.value) || 10)) })}
                          className={inputClass + ' pr-10'}
                        />
                        <span className="absolute right-4 top-1/2 -translate-y-1/2 text-[#8c9ab0] text-sm font-semibold">%</span>
                      </div>
                      <p className="text-[12px] leading-relaxed text-[#8c9ab0] mt-1.5">Most academies set this at 10–15%</p>
                    </div>

                    <div className="bg-[#4ecde6]/[0.06] border border-[#4ecde6]/20 rounded-2xl p-4 text-sm space-y-1.5">
                      <p className="text-[#4ecde6] font-semibold text-xs uppercase tracking-wider">Example</p>
                      <p className="text-white/70">
                        If the Smith family signs up Jamie at <strong className="text-white">£50/mo</strong>, then later adds his sister Lily:
                      </p>
                      <ul className="text-white/80 space-y-0.5 pl-4 list-disc marker:text-[#4ecde6]">
                        <li>Jamie: £50/mo (no change)</li>
                        <li>Lily: £{(50 * (1 - form.sibling_discount_percent / 100)).toFixed(2)}/mo ({form.sibling_discount_percent}% off applied automatically)</li>
                        <li>Family total: £{(50 + 50 * (1 - form.sibling_discount_percent / 100)).toFixed(2)}/mo</li>
                      </ul>
                    </div>
                  </>
                )}

                <button
                  onClick={() => handleSave({
                    sibling_discount_enabled: form.sibling_discount_enabled,
                    sibling_discount_percent: form.sibling_discount_percent,
                  })}
                  disabled={saving}
                  className="inline-flex h-[42px] items-center justify-center rounded-[11px] bg-[#4ecde6] px-[18px] text-sm font-semibold text-[#04141a] transition-colors hover:bg-[#8fe3f2] disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save sibling discount'}
                </button>
              </div>

              {/* Quarterly (3-month prepay) billing */}
              <div className="relative overflow-hidden rounded-3xl border border-[#243652] bg-gradient-to-b from-[#132238] to-[#0d1726] p-5 shadow-[0_18px_50px_-24px_rgba(0,0,0,0.9)] sm:p-7 space-y-5">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h2 className="font-display text-xl font-extrabold tracking-[-0.01em] text-white">Quarterly Billing (3-Month Prepay)</h2>
                    <p className="text-sm text-[#a9b6ca] mt-1 max-w-lg">
                      Give parents the option to pay upfront for 3 months with a discount. Improves your cash flow
                      and reduces churn. You choose whether to offer it and how much to discount.
                    </p>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer flex-shrink-0 mt-1">
                    <input
                      type="checkbox"
                      checked={form.quarterly_billing_enabled}
                      onChange={(e) => setForm({ ...form, quarterly_billing_enabled: e.target.checked })}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-[#293b58] peer-focus:ring-2 peer-focus:ring-accent/30 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#4ecde6]"></div>
                  </label>
                </div>

                {form.quarterly_billing_enabled && (
                  <>
                    <div className="max-w-xs">
                      <label className="block text-[13px] font-semibold text-[#c9d3e1] mb-1.5">Discount percentage</label>
                      <div className="relative">
                        <input
                          type="number"
                          min={0}
                          max={50}
                          step={1}
                          value={form.quarterly_discount_percent}
                          onChange={(e) => setForm({ ...form, quarterly_discount_percent: Math.max(0, Math.min(50, Number(e.target.value) || 0)) })}
                          className={inputClass + ' pr-10'}
                        />
                        <span className="absolute right-4 top-1/2 -translate-y-1/2 text-[#8c9ab0] text-sm font-semibold">%</span>
                      </div>
                      <p className="text-[12px] leading-relaxed text-[#8c9ab0] mt-1.5">Common: 5–10%. Set to 0 to still offer prepay without a discount.</p>
                    </div>

                    <div className="bg-[#4ecde6]/[0.06] border border-[#4ecde6]/20 rounded-2xl p-4 text-sm space-y-1.5">
                      <p className="text-[#4ecde6] font-semibold text-xs uppercase tracking-wider">Example on a £50/mo plan</p>
                      <ul className="text-white/80 space-y-0.5 pl-4 list-disc marker:text-[#4ecde6]">
                        <li>Monthly: £50 × 3 = £150</li>
                        <li>Quarterly: <strong className="text-white">£{(150 * (1 - form.quarterly_discount_percent / 100)).toFixed(2)}</strong> upfront ({form.quarterly_discount_percent}% off)</li>
                        <li>Parent saves: £{(150 * form.quarterly_discount_percent / 100).toFixed(2)} · Effective rate: £{(150 * (1 - form.quarterly_discount_percent / 100) / 3).toFixed(2)}/mo</li>
                      </ul>
                    </div>
                  </>
                )}

                {!form.quarterly_billing_enabled && (
                  <div className="bg-[#0b1524]/50 border border-white/[0.07] rounded-2xl p-4 text-sm text-[#a9b6ca]">
                    Parents will only see monthly billing. Quarterly option is hidden from your booking page.
                  </div>
                )}

                <button
                  onClick={() => handleSave({
                    quarterly_billing_enabled: form.quarterly_billing_enabled,
                    quarterly_discount_percent: form.quarterly_discount_percent,
                  })}
                  disabled={saving}
                  className="inline-flex h-[42px] items-center justify-center rounded-[11px] bg-[#4ecde6] px-[18px] text-sm font-semibold text-[#04141a] transition-colors hover:bg-[#8fe3f2] disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save quarterly billing'}
                </button>
              </div>

              {/* Cancellation retention offer */}
              <div className="relative overflow-hidden rounded-3xl border border-[#243652] bg-gradient-to-b from-[#132238] to-[#0d1726] p-5 shadow-[0_18px_50px_-24px_rgba(0,0,0,0.9)] sm:p-7 space-y-5">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h2 className="font-display text-xl font-extrabold tracking-[-0.01em] text-white">Cancellation Retention Offer</h2>
                    <p className="text-sm text-[#a9b6ca] mt-1 max-w-lg">
                      When a parent tries to cancel, offer them a last-chance discount to stay.
                      Typically saves 30–40% of potential churn. You choose the discount and how long it lasts.
                    </p>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer flex-shrink-0 mt-1">
                    <input
                      type="checkbox"
                      checked={form.retention_offer_enabled}
                      onChange={(e) => setForm({ ...form, retention_offer_enabled: e.target.checked })}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-[#293b58] peer-focus:ring-2 peer-focus:ring-accent/30 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#4ecde6]"></div>
                  </label>
                </div>

                {form.retention_offer_enabled && (
                  <>
                    {/* Quick presets */}
                    <div>
                      <label className="block text-[13px] font-semibold text-[#c9d3e1] mb-2">Quick presets</label>
                      <div className="flex flex-wrap gap-2">
                        {[
                          { label: '25% off forever', p: 25, m: null },
                          { label: '50% off for 2 months', p: 50, m: 2 },
                          { label: '50% off for 1 month', p: 50, m: 1 },
                          { label: '10% off forever', p: 10, m: null },
                        ].map((preset) => {
                          const active = form.retention_offer_percent === preset.p && form.retention_offer_months === preset.m
                          return (
                            <button
                              key={preset.label}
                              type="button"
                              onClick={() => setForm({ ...form, retention_offer_percent: preset.p, retention_offer_months: preset.m })}
                              className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                                active
                                  ? 'bg-[#4ecde6] text-[#0a0a0a]'
                                  : 'border border-[#293b58] text-[#a9b6ca] hover:text-white'
                              }`}
                            >
                              {preset.label}
                            </button>
                          )
                        })}
                      </div>
                    </div>

                    {/* Custom inputs */}
                    <div className="grid grid-cols-2 gap-4 max-w-md">
                      <div>
                        <label className="block text-[13px] font-semibold text-[#c9d3e1] mb-1.5">Discount %</label>
                        <div className="relative">
                          <input
                            type="number"
                            min={1}
                            max={90}
                            step={1}
                            value={form.retention_offer_percent}
                            onChange={(e) => setForm({ ...form, retention_offer_percent: Math.max(1, Math.min(90, Number(e.target.value) || 25)) })}
                            className={inputClass + ' pr-10'}
                          />
                          <span className="absolute right-4 top-1/2 -translate-y-1/2 text-[#8c9ab0] text-sm font-semibold">%</span>
                        </div>
                      </div>
                      <div>
                        <label className="block text-[13px] font-semibold text-[#c9d3e1] mb-1.5">Duration</label>
                        <select
                          value={form.retention_offer_months == null ? 'forever' : String(form.retention_offer_months)}
                          onChange={(e) => setForm({ ...form, retention_offer_months: e.target.value === 'forever' ? null : Number(e.target.value) })}
                          className={inputClass}
                        >
                          <option value="forever">Forever</option>
                          <option value="1">1 month</option>
                          <option value="2">2 months</option>
                          <option value="3">3 months</option>
                          <option value="6">6 months</option>
                          <option value="12">12 months</option>
                        </select>
                      </div>
                    </div>

                    <div className="bg-[#4ecde6]/[0.06] border border-[#4ecde6]/20 rounded-2xl p-4 text-sm space-y-1.5">
                      <p className="text-[#4ecde6] font-semibold text-xs uppercase tracking-wider">What parents will see</p>
                      <p className="text-white/70">
                        When a parent on a <strong className="text-white">£50/mo</strong> plan tries to cancel:
                      </p>
                      <p className="text-white/80 pl-4">
                        &quot;Wait! How about <strong className="text-[#4ecde6]">{form.retention_offer_percent}% off</strong> your subscription — {form.retention_offer_months ? `for ${form.retention_offer_months} month${form.retention_offer_months !== 1 ? 's' : ''}` : 'forever'}?&quot;
                      </p>
                      <p className="text-white/60 text-xs pl-4">
                        New rate: £{(50 * (1 - form.retention_offer_percent / 100)).toFixed(2)}/mo
                        {form.retention_offer_months
                          ? ` for ${form.retention_offer_months} month${form.retention_offer_months !== 1 ? 's' : ''}, then back to £50/mo`
                          : ' for as long as they stay subscribed'}
                      </p>
                    </div>
                  </>
                )}

                {!form.retention_offer_enabled && (
                  <div className="bg-[#0b1524]/50 border border-white/[0.07] rounded-2xl p-4 text-sm text-[#a9b6ca]">
                    No retention offer will be shown. Parents clicking cancel go straight to the confirmation step.
                  </div>
                )}

                <button
                  onClick={() => handleSave({
                    retention_offer_enabled: form.retention_offer_enabled,
                    retention_offer_percent: form.retention_offer_percent,
                    retention_offer_months: form.retention_offer_months,
                  })}
                  disabled={saving}
                  className="inline-flex h-[42px] items-center justify-center rounded-[11px] bg-[#4ecde6] px-[18px] text-sm font-semibold text-[#04141a] transition-colors hover:bg-[#8fe3f2] disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save retention offer'}
                </button>
              </div>
            </div>
          )}

          {tab === 'Website Embed' && org && <EmbedCode slug={form.slug} />}

          {tab === 'Data & Backups' && (
            <div className="relative overflow-hidden rounded-3xl border border-[#243652] bg-gradient-to-b from-[#132238] to-[#0d1726] p-5 shadow-[0_18px_50px_-24px_rgba(0,0,0,0.9)] sm:p-7 space-y-5">
              <h2 className="font-display text-xl font-extrabold tracking-[-0.01em] text-white">Data & Backups</h2>
              <div className="p-4 rounded-2xl border border-white/[0.07] bg-[#0b1524]/50 space-y-3">
                <div>
                  <p className="font-semibold text-sm">Export All Data</p>
                  <p className="text-xs text-[#a9b6ca]">Download a backup of all your academy data as JSON</p>
                </div>
                <DataExportButton />
              </div>
            </div>
          )}

          {tab === 'Danger Zone' && (
            <div className="relative overflow-hidden rounded-3xl border border-red-500/25 bg-gradient-to-b from-[#1d1a26] to-[#0d1726] p-5 sm:p-7 space-y-5">
              <h2 className="font-display text-xl font-extrabold tracking-[-0.01em] text-red-300">Danger Zone</h2>
              <p className="text-sm text-[#a9b6ca]">These actions are irreversible. Please be careful.</p>

              <div className="p-4 rounded-2xl border border-white/[0.07] bg-[#0b1524]/50 space-y-3">
                <div>
                  <p className="font-semibold text-sm">Export All Data</p>
                  <p className="text-xs text-[#a9b6ca]">Download all your academy data as CSV files</p>
                </div>
                <a
                  href="/dashboard/exports"
                  className="inline-block px-4 py-2 text-xs font-semibold rounded-[10px] border border-white/[0.12] text-white transition-colors hover:border-[#4ecde6]"
                >
                  Go to Exports
                </a>
              </div>

              <div className="p-4 rounded-2xl border border-red-500/25 bg-red-500/[0.08] space-y-3">
                <div>
                  <p className="font-semibold text-sm text-red-400">Delete Academy</p>
                  <p className="text-xs text-[#a9b6ca]">Permanently delete your academy and all data. This cannot be undone.</p>
                </div>
                <div>
                  <label className="text-xs text-[#a9b6ca] block mb-1.5">
                    Type <strong className="text-red-300">{form.name}</strong> to confirm
                  </label>
                  <input
                    className="w-full bg-[#0b1524] border border-red-500/30 rounded-[11px] px-4 py-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-red-500/30"
                    value={deleteConfirm}
                    onChange={e => setDeleteConfirm(e.target.value)}
                    placeholder={form.name}
                  />
                </div>
                <button
                  disabled={deleteConfirm !== form.name}
                  className="px-4 py-2 rounded-lg text-xs font-bold bg-red-500 text-white hover:bg-red-600 disabled:opacity-30 disabled:cursor-not-allowed transition-all"
                >
                  Delete Academy Forever
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

/** The same tabs, grouped for the section nav on a computer. Every tab in TABS appears once. */
const TAB_GROUPS: { label: string; tabs: Tab[] }[] = [
  { label: 'Your academy', tabs: ['General', 'Branding', 'Website Embed'] },
  { label: 'People', tabs: ['Team', 'Scoring', 'Email'] },
  { label: 'Money', tabs: ['Billing'] },
  { label: 'Safety', tabs: ['Data & Backups', 'Danger Zone'] },
]

/** One plain line under the nav saying what each section is for. */
const TAB_BLURB: Record<Tab, string> = {
  'General': 'Your academy name, contact details, review link and free trials.',
  'Branding': 'Colour, logo, banner photo, video and the questions on your booking page.',
  'Team': 'Coaches and admins who can sign in, and your parent booking link.',
  'Scoring': 'What coaches score players on in reports.',
  'Email': 'The emails Player Portal sends for you.',
  'Billing': 'Your Player Portal plan, Stripe, and the discounts parents can get.',
  'Website Embed': 'Put booking on your own website.',
  'Data & Backups': 'Download a copy of your academy data.',
  'Danger Zone': 'Exports and deleting your academy.',
}

/** Small line icons for the section nav (no emoji). */
function TabIcon({ name }: { name: Tab }) {
  const paths: Record<Tab, React.ReactNode> = {
    'General': <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></>,
    'Branding': <><circle cx="13.5" cy="6.5" r="1.5" /><circle cx="17.5" cy="10.5" r="1.5" /><circle cx="8.5" cy="7.5" r="1.5" /><circle cx="6.5" cy="12.5" r="1.5" /><path d="M12 2a10 10 0 0 0 0 20c.9 0 1.6-.7 1.6-1.6 0-.4-.2-.8-.4-1.1-.3-.3-.4-.7-.4-1.1 0-.9.7-1.6 1.6-1.6H16a6 6 0 0 0 6-6c0-4.9-4.5-8.6-10-8.6z" /></>,
    'Team': <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8" /></>,
    'Scoring': <><path d="M3 3v18h18" /><path d="M7 15l4-4 3 3 5-6" /></>,
    'Email': <><rect x="2" y="4" width="20" height="16" rx="2" /><path d="M22 6l-10 7L2 6" /></>,
    'Billing': <><rect x="2" y="5" width="20" height="14" rx="2" /><path d="M2 10h20" /></>,
    'Website Embed': <><circle cx="12" cy="12" r="10" /><path d="M2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20" /></>,
    'Data & Backups': <><ellipse cx="12" cy="5" rx="9" ry="3" /><path d="M21 12c0 1.7-4 3-9 3s-9-1.3-9-3M3 5v14c0 1.7 4 3 9 3s9-1.3 9-3V5" /></>,
    'Danger Zone': <><path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /><path d="M12 9v4M12 17h.01" /></>,
  }
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {paths[name]}
    </svg>
  )
}

/** Mirrors DEFAULT_BOOKING_FAQS on the booking page — the starting point for "Edit them". */
const STANDARD_FAQS: { q: string; a: string }[] = [
  { q: 'What should my child wear?', a: 'Comfortable sportswear, shin pads, and appropriate footwear for the surface (astroturf trainers or football boots). Please bring a water bottle too.' },
  { q: 'What happens if it rains?', a: 'Sessions run in all weather unless conditions are unsafe. If a session is cancelled due to extreme weather, we will notify you in advance and offer a make-up session.' },
  { q: 'Can I change sessions?', a: 'Yes! You can switch between available sessions at any time by contacting us or through your parent portal. Subject to availability.' },
  { q: 'What age groups do you cater for?', a: 'We offer classes for children of all ages, from toddlers through to teens. Check our weekly schedule above to find the right group for your child.' },
  { q: 'Is there a trial session available?', a: 'Yes — most classes offer a trial session so your child can experience our coaching before committing. The trial price (if any) is shown on the class page when you book. Tap "Book a Trial" to get started.' },
]
