'use client'

import { useState } from 'react'
import { PALETTE_ICON_PATHS } from '@/components/ui/PaletteIcon'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { canDeletePlan } from '@/lib/plan-delete-guard'
import { pricesForClass } from '@/lib/class-prices'

interface Plan {
  id: string
  name: string
  amount: number
  interval: string
  sessions_per_week: number | null
  description: string | null
  is_active: boolean
  class_type: string | null
  training_group_id: string | null
}

const CLASS_TYPES = [
  { value: 'group', label: 'Group Training', color: 'bg-blue-500/15 text-blue-400' },
  { value: 'small_group', label: 'Small Group', color: 'bg-purple-500/15 text-purple-400' },
  { value: '1-2-1', label: '1-2-1 Sessions', color: 'bg-amber-500/15 text-amber-400' },
  { value: '2-1', label: '2-1 Sessions', color: 'bg-orange-500/15 text-orange-400' },
  { value: 'gk', label: 'Goalkeeper', color: 'bg-green-500/15 text-green-400' },
  { value: 'soccer_tots', label: 'Soccer Tots', color: 'bg-pink-500/15 text-pink-400' },
  { value: 'academy', label: 'Academy', color: 'bg-indigo-500/15 text-indigo-400' },
  { value: 'accelerator', label: 'Accelerator', color: 'bg-cyan-500/15 text-cyan-400' },
  { value: 'elite', label: 'Elite', color: 'bg-red-500/15 text-red-400' },
  { value: 'girls', label: 'Girls', color: 'bg-rose-500/15 text-rose-400' },
  { value: 'adults', label: 'Adults', color: 'bg-slate-500/15 text-slate-400' },
  { value: 'camp', label: 'Football Camp', color: 'bg-lime-500/15 text-lime-400' },
  { value: 'intensity', label: 'Intensity Training', color: 'bg-red-500/15 text-red-400' },
]

const inputCls = 'w-full px-3 py-2.5 bg-[#142236] border border-[#293b58] rounded-xl text-white placeholder:text-white/30 focus:outline-none focus:ring-2 focus:ring-[#4ecde6]/30 focus:border-[#4ecde6]/50 transition-all'

interface ClassRef { id: string; name: string; day_of_week: string | null; time_slot: string | null; class_type?: string | null }

export default function PlanManager({
  orgId,
  existingPlans,
  classes = [],
}: {
  orgId: string
  existingPlans: Plan[]
  /** Classes any class-specific plan is attached to, so the list can name them. */
  classes?: ClassRef[]
}) {
  const router = useRouter()
  const [plans, setPlans] = useState<Plan[]>(existingPlans)
  const [showAdd, setShowAdd] = useState(false)
  const [loading, setLoading] = useState(false)

  // New plan form
  const [newName, setNewName] = useState('')
  const [newAmount, setNewAmount] = useState('')
  const [newSessions, setNewSessions] = useState('1')
  const [newDescription, setNewDescription] = useState('')
  const [newClassType, setNewClassType] = useState('group')

  // Group plans by class_type.
  //
  // The branch for class-specific plans used to be an empty comment, so a plan
  // attached to a single class worked perfectly on the booking page and was
  // INVISIBLE here — not listed, not editable, not deletable. An academy could
  // create one and then have no way to find it again. They are now listed in
  // their own section with the class they belong to.
  const grouped: Record<string, Plan[]> = {}
  const unlinked: Plan[] = []
  const classSpecific: Plan[] = []
  for (const p of plans) {
    if (p.training_group_id) {
      classSpecific.push(p)
    } else if (p.class_type) {
      if (!grouped[p.class_type]) grouped[p.class_type] = []
      grouped[p.class_type].push(p)
    } else {
      unlinked.push(p)
    }
  }
  const classById = new Map(classes.map((c) => [c.id, c]))

  async function handleAddPlan() {
    if (!newName || !newAmount) return
    setLoading(true)
    const supabase = createClient()
    const { data, error } = await supabase
      .from('subscription_plans')
      .insert({
        name: newName,
        amount: parseFloat(newAmount),
        interval: 'month',
        sessions_per_week: parseInt(newSessions) || 0,
        description: newDescription || null,
        organisation_id: orgId,
        training_group_id: null,
        class_type: newClassType,
        is_active: true,
        active: true,
      })
      .select()
      .single()

    if (error) {
      alert(error.message)
    } else if (data) {
      setPlans([...plans, data as Plan])
      setNewName('')
      setNewAmount('')
      setNewSessions('1')
      setNewDescription('')
      setShowAdd(false)
      router.refresh()
    }
    setLoading(false)
  }

  async function handleDelete(planId: string) {
    const plan = plans.find((p) => p.id === planId)
    const check = await canDeletePlan(planId, plan?.name)
    if (!check.ok) { alert(check.message); return }
    if (!confirm(`Delete "${plan?.name ?? 'this plan'}"? Nobody is on it, so nothing is affected.`)) return
    const supabase = createClient()
    const { error } = await supabase.from('subscription_plans').delete().eq('id', planId)
    if (error) { alert(error.message); return }
    setPlans(plans.filter(p => p.id !== planId))
    router.refresh()
  }

  async function handleToggle(planId: string, isActive: boolean) {
    const supabase = createClient()
    await supabase.from('subscription_plans').update({ is_active: !isActive, active: !isActive }).eq('id', planId)
    setPlans(plans.map(p => p.id === planId ? { ...p, is_active: !isActive } : p))
  }

  async function handleDuplicate(plan: Plan) {
    const supabase = createClient()
    const { data } = await supabase
      .from('subscription_plans')
      .insert({
        name: plan.name + ' (copy)',
        amount: plan.amount,
        interval: plan.interval,
        sessions_per_week: plan.sessions_per_week,
        description: plan.description,
        organisation_id: orgId,
        training_group_id: null,
        class_type: plan.class_type,
        is_active: true,
        active: true,
      })
      .select()
      .single()
    if (data) { setPlans([...plans, data as Plan]); router.refresh() }
  }

  // The label an academy leaves on the default "1 session a week" is noise, and
  // wrong for plans like "2x per week" that were never changed from it. Only
  // say it when the academy set something else.
  const sessionsLabel = (n: number | null) =>
    n === 0 ? 'Unlimited sessions' : n && n > 1 ? `${n} sessions a week` : null
  const price = (n: number) => Number(n).toFixed(Number(n) % 1 ? 2 : 0)
  const quietBtn = 'rounded-[9px] border border-[#293b58] bg-white/[0.04] px-2.5 py-1.5 text-xs font-semibold text-[#c4cfdf] transition-colors hover:border-[#4ecde6] hover:text-[#eef2f9]'
  const card = 'rounded-3xl border border-[#243652] bg-gradient-to-b from-[#132238] to-[#0d1726] shadow-[0_18px_40px_rgba(0,0,0,0.32)]'
  const statCard = 'flex flex-col gap-2 rounded-3xl border border-[#243652] bg-gradient-to-b from-[#132238] to-[#0d1726] px-5 py-[18px] shadow-[0_18px_40px_rgba(0,0,0,0.32)]'
  const statLabel = 'text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8c9ab0]'
  const statNum = 'font-display text-[28px] font-extrabold leading-none tracking-[-0.02em] tabular-nums sm:text-[32px]'
  const sectionHeading = 'mb-2 flex items-baseline gap-2 font-display text-[17px] font-bold tracking-[-0.01em] text-[#eef2f9]'

  // Which classes each plan actually lands on, by the booking page's own rule.
  const priceRows = plans.map((p) => ({ ...p, active: p.is_active }))
  const showsOn = (plan: Plan) => (plan.is_active ? classes.filter((c) => pricesForClass(priceRows, c).prices.some((x) => x.id === plan.id)) : [])
  const classLabel = (c: ClassRef) => `${c.name}${c.day_of_week ? ` (${c.day_of_week.slice(0, 3)})` : ''}`
  const classList = (list: ClassRef[]) => list.length <= 6 ? list.map(classLabel).join(', ') : `${list.slice(0, 6).map(classLabel).join(', ')} and ${list.length - 6} more`
  const showsOnLine = (plan: Plan) => {
    if (!plan.is_active) return null
    const on = showsOn(plan)
    return on.length
      ? <p data-testid="plan-shows-on" className="mt-1 text-[12.5px] leading-snug text-[#a9b6ca]">Shows on {on.length} {on.length === 1 ? 'class' : 'classes'}: <span className="text-[#eef2f9]">{classList(on)}</span></p>
      : <p data-testid="plan-shows-on" className="mt-1 text-[12.5px] leading-snug text-[#d8a95a]">Shows on no classes, so parents can&apos;t see this price anywhere.</p>
  }
  const newPlanClasses = classes.filter((c) => c.class_type === newClassType && !plans.some((p) => p.is_active && p.training_group_id === c.id))

  const planRow = (plan: Plan, where: React.ReactNode | null, editHref: string) => (
    <li key={plan.id} className={`flex flex-col gap-2.5 px-4 py-4 sm:flex-row sm:items-center sm:gap-4 sm:px-5 ${plan.is_active ? '' : 'opacity-60'}`}>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-semibold text-[#eef2f9]">{plan.name}</p>
        {(where || sessionsLabel(plan.sessions_per_week) || plan.description) && (
          <p className="mt-0.5 truncate text-[12.5px] text-[#a9b6ca]">
            {where}
            {!where && [sessionsLabel(plan.sessions_per_week), plan.description].filter(Boolean).join(' · ')}
          </p>
        )}
        {showsOnLine(plan)}
      </div>
      <div className="flex flex-wrap items-center gap-3 sm:flex-nowrap sm:gap-4">
        <p className="text-sm tabular-nums text-[#eef2f9] sm:w-28 sm:text-right">
          <span className="font-display text-lg font-extrabold">&pound;{price(plan.amount)}</span>
          <span className="text-xs text-[#a9b6ca]"> a month</span>
        </p>
        <span className={`inline-flex w-[104px] items-center justify-center gap-[7px] rounded-full px-2.5 py-1 text-xs font-semibold ${
          plan.is_active ? 'bg-[#67c79a]/[0.12] text-[#7fd4ab]' : 'bg-white/[0.06] text-[#a9b6ca]'
        }`}>
          <span className={`h-[7px] w-[7px] rounded-full ${plan.is_active ? 'bg-[#67c79a]' : 'bg-[#8c9ab0]'}`} aria-hidden />
          {plan.is_active ? 'On sale' : 'Switched off'}
        </span>
        <div className="ml-auto flex items-center gap-2 sm:ml-0">
          <a href={editHref} className={quietBtn}>Edit</a>
          <button onClick={() => handleToggle(plan.id, plan.is_active)} className={`${quietBtn} w-[84px]`}>
            {plan.is_active ? 'Switch off' : 'Switch on'}
          </button>
          <details className="relative">
            <summary className={`${quietBtn} cursor-pointer list-none [&::-webkit-details-marker]:hidden`} aria-label={`More for ${plan.name}`}>More</summary>
            <div className="absolute right-0 z-10 mt-1 w-44 overflow-hidden rounded-xl border border-[#293b58] bg-[#132238] py-1 shadow-xl">
              {!plan.training_group_id && (
                <button onClick={() => handleDuplicate(plan)} className="block w-full px-3 py-2 text-left text-xs text-[#eef2f9] hover:bg-white/[0.06]">Make a copy</button>
              )}
              <button onClick={() => handleDelete(plan.id)} className="block w-full px-3 py-2 text-left text-xs text-[#e0736d] hover:bg-white/[0.06]">Delete plan</button>
            </div>
          </details>
        </div>
      </div>
    </li>
  )

  const onSale = plans.filter((p) => p.is_active).length
  const sortPlans = (list: Plan[]) => [...list].sort((x, y) => Number(y.is_active) - Number(x.is_active) || Number(x.amount) - Number(y.amount))

  const amounts = plans.filter((p) => p.is_active).map((p) => Number(p.amount))

  return (
    <div className="space-y-7">
      {plans.length > 0 && (
        <section aria-label="Your plans at a glance" className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4" data-testid="plans-summary">
          <div className={statCard}>
            <p className={statLabel}>On sale</p>
            <p className={`${statNum} text-white`}>{onSale}</p>
            <p className="text-[12.5px] text-[#a9b6ca]">{plans.length - onSale > 0 ? `${plans.length - onSale} switched off` : 'every plan is on sale'}</p>
          </div>
          <div className={statCard}>
            <p className={statLabel}>Lowest price</p>
            <p className={`${statNum} text-white`}>{amounts.length ? <>&pound;{price(Math.min(...amounts))}</> : '–'}</p>
            <p className="text-[12.5px] text-[#a9b6ca]">a month, on sale now</p>
          </div>
          <div className={statCard}>
            <p className={statLabel}>Highest price</p>
            <p className={`${statNum} text-white`}>{amounts.length ? <>&pound;{price(Math.max(...amounts))}</> : '–'}</p>
            <p className="text-[12.5px] text-[#a9b6ca]">a month, on sale now</p>
          </div>
          <div className={statCard}>
            <p className={statLabel}>One class only</p>
            <p className={`${statNum} text-white`}>{classSpecific.length}</p>
            <p className="text-[12.5px] text-[#a9b6ca]">{classSpecific.length ? 'set from a class page' : 'every plan covers a class type'}</p>
          </div>
        </section>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-[#a9b6ca]">
          {plans.length === 0 ? 'No plans yet.' : `${onSale} on sale${plans.length - onSale > 0 ? ` · ${plans.length - onSale} switched off` : ''}. Each plan says which classes parents will see it on.`}
        </p>
        {!showAdd && (
          <button onClick={() => setShowAdd(true)} className="inline-flex h-10 items-center gap-1.5 rounded-[10px] bg-[#4ecde6] px-4 text-[13px] font-semibold text-[#04141a] transition-colors hover:bg-[#8fe3f2]">
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2} aria-hidden><path strokeLinecap="round" d="M12 5v14M5 12h14" /></svg>
            Add plan
          </button>
        )}
      </div>

      {/* Plans by class type: one quiet heading, one list */}
      {CLASS_TYPES.map(type => {
        const typePlans = grouped[type.value] || []
        if (typePlans.length === 0) return null
        return (
          <section key={type.value} data-testid="plans-type-list">
            <h2 className={sectionHeading}>
              {type.label}
              <span className="font-sans text-xs font-normal tabular-nums text-[#8c9ab0]">{typePlans.length} {typePlans.length === 1 ? 'plan' : 'plans'}</span>
            </h2>
            <ul className={`divide-y divide-white/[0.06] ${card}`}>
              {sortPlans(typePlans).map(plan => planRow(plan, null, '/dashboard/payments?tab=manage'))}
            </ul>
          </section>
        )
      })}

      {/* Plans with no class type: the fallback when a class has nothing else. Previously not listed here at all. */}
      {unlinked.length > 0 && (
        <section data-testid="plans-unlinked">
          <h2 className={`${sectionHeading} !mb-1`}>
            Any class
            <span className="font-sans text-xs font-normal tabular-nums text-[#8c9ab0]">{unlinked.length} {unlinked.length === 1 ? 'plan' : 'plans'}</span>
          </h2>
          <p className="mb-2.5 text-[13px] text-[#a9b6ca]">No class type set. These show on a class only when it has no plan of its own type.</p>
          <ul className={`divide-y divide-white/[0.06] ${card}`}>
            {sortPlans(unlinked).map(plan => planRow(plan, null, '/dashboard/payments?tab=manage'))}
          </ul>
        </section>
      )}

      {/* Plans attached to one specific class. */}
      {classSpecific.length > 0 && (
        <section data-testid="class-specific-plans">
          <h2 className={`${sectionHeading} !mb-1`}>
            One class only
            <span className="font-sans text-xs font-normal tabular-nums text-[#8c9ab0]">{classSpecific.length} {classSpecific.length === 1 ? 'plan' : 'plans'}</span>
          </h2>
          <p className="mb-2.5 text-[13px] text-[#a9b6ca]">These show on one class instead of every class of that type. Parents booking that class see only these.</p>
          <ul className={`divide-y divide-white/[0.06] ${card}`}>
            {sortPlans(classSpecific).map(plan => {
              const cls = classById.get(plan.training_group_id as string)
              return planRow(
                plan,
                cls
                  ? <>Only on <span className="text-[#eef2f9]">{cls.name}</span>{cls.day_of_week ? ` · ${cls.day_of_week}` : ''}{cls.time_slot ? ` ${cls.time_slot}` : ''}</>
                  : <span className="text-[#d8a95a]">Attached to a class that no longer exists</span>,
                cls ? `/dashboard/groups/${cls.id}/plans` : '/dashboard/payments?tab=manage',
              )
            })}
          </ul>
        </section>
      )}

      {/* Empty state for types with no plans */}
      {Object.keys(grouped).length === 0 && classSpecific.length === 0 && unlinked.length === 0 && (
        <div className={`${card} px-6 py-12 text-center`}>
          <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-[#4ecde6]/30 bg-[#4ecde6]/15"><svg className="h-6 w-6 text-[#4ecde6]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6}>{PALETTE_ICON_PATHS['card']}</svg></span>
          <h3 className="mb-1 font-display text-lg font-extrabold">No plans yet</h3>
          <p className="text-sm text-[#a9b6ca]">Create your first plan — it&apos;ll apply to all classes of that type</p>
        </div>
      )}

      {/* Add plan form */}
      {showAdd ? (
        <div className={`${card} space-y-4 p-5 sm:p-6`}>
          <h3 className="font-display text-[17px] font-bold text-white">New Plan</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="mb-1.5 block text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8c9ab0]">Which classes get this price? *</label>
              <select value={newClassType} onChange={(e) => setNewClassType(e.target.value)} className={inputCls + ' appearance-none'}>
                {CLASS_TYPES.map(t => (
                  <option key={t.value} value={t.value} className="bg-[#142236]">Every {t.label} class</option>
                ))}
              </select>
              {newPlanClasses.length
                ? <p data-testid="new-plan-shows-on" className="mt-1.5 text-[12.5px] leading-snug text-[#a9b6ca]">This price will show on {newPlanClasses.length} {newPlanClasses.length === 1 ? 'class' : 'classes'}: <span className="text-[#eef2f9]">{classList(newPlanClasses)}</span></p>
                : <p data-testid="new-plan-shows-on" className="mt-1.5 text-[12.5px] leading-snug text-[#d8a95a]">No classes are this type yet, so parents won&apos;t see this price anywhere.</p>}
            </div>
            <div>
              <label className="mb-1.5 block text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8c9ab0]">Plan Name *</label>
              <input type="text" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="e.g. 1 Session / Week" className={inputCls} />
            </div>
            <div>
              <label className="mb-1.5 block text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8c9ab0]">Price (£/month) *</label>
              <input type="number" value={newAmount} onChange={(e) => setNewAmount(e.target.value)} placeholder="30" step="0.01" className={inputCls} />
            </div>
            <div>
              <label className="mb-1.5 block text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8c9ab0]">Sessions / Week</label>
              <select value={newSessions} onChange={(e) => setNewSessions(e.target.value)} className={inputCls + ' appearance-none'}>
                <option value="1" className="bg-[#142236]">1 session</option>
                <option value="2" className="bg-[#142236]">2 sessions</option>
                <option value="3" className="bg-[#142236]">3 sessions</option>
                <option value="4" className="bg-[#142236]">4 sessions</option>
                <option value="0" className="bg-[#142236]">Unlimited</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8c9ab0]">Description</label>
              <input type="text" value={newDescription} onChange={(e) => setNewDescription(e.target.value)} placeholder="Optional description" className={inputCls} />
            </div>
          </div>
          <div className="flex gap-3">
            <button onClick={handleAddPlan} disabled={loading || !newName || !newAmount} className="h-10 rounded-[10px] bg-[#4ecde6] px-5 text-sm font-semibold text-[#04141a] transition-colors hover:bg-[#8fe3f2] disabled:opacity-50">
              {loading ? 'Adding...' : 'Create Plan'}
            </button>
            <button onClick={() => setShowAdd(false)} className="h-10 rounded-[10px] border border-[#293b58] px-5 text-sm font-semibold text-[#c4cfdf] transition-colors hover:bg-white/[0.06] hover:text-white">Cancel</button>
          </div>
        </div>
      ) : null}

      {/* Applies to info */}
      <details className={`${card} px-5 py-4`}>
        <summary className="cursor-pointer text-[15px] font-semibold text-[#eef2f9]">Which plans does a parent see on a class?</summary>
        <div className="mt-3 space-y-2 text-[13px] leading-relaxed text-[#a9b6ca]">
          <p>1. If a class has <strong className="text-white">class-specific plans</strong> (set from Classes → Plans), those show first</p>
          <p>2. If not, plans matching the <strong className="text-white">class type</strong> (created here) are shown</p>
          <p>3. If neither exist, <strong className="text-white">org-wide plans</strong> (no type set) are shown as fallback</p>
        </div>
      </details>
    </div>
  )
}
