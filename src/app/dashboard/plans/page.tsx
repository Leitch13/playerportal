import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import PlanManager from './PlanManager'

export default async function PlansPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/signin')

  const { data: role } = await supabase.rpc('get_my_role')
  if (role !== 'admin') redirect('/dashboard')

  const { data: orgId } = await supabase.rpc('get_my_org')

  const { data: plans } = await supabase
    .from('subscription_plans')
    .select('*')
    .eq('organisation_id', orgId)
    .order('class_type', { ascending: true })
    .order('amount', { ascending: true })

  // Names for the classes any class-specific plan is attached to. Without
  // these the list could only show an id, which tells an academy nothing.
  const classIds = [...new Set((plans || []).map((p) => p.training_group_id).filter(Boolean))] as string[]
  const { data: groups } = classIds.length
    ? await supabase
        .from('training_groups')
        .select('id, name, day_of_week, time_slot')
        .in('id', classIds)
    : { data: [] }

  return (
    <div className="space-y-6 text-white">
      <div className="min-w-0">
        <h1 className="font-display text-[28px] font-extrabold tracking-[-0.02em] text-white sm:text-[32px]">Plans &amp; Pricing</h1>
        <p className="mt-1 text-sm text-[#a9b6ca]">What parents can sign up to, and what each costs a month.</p>
      </div>

      <PlanManager
        orgId={orgId as string}
        existingPlans={(plans || []) as Array<{
          id: string
          name: string
          amount: number
          interval: string
          sessions_per_week: number | null
          description: string | null
          is_active: boolean
          class_type: string | null
          training_group_id: string | null
        }>}
        classes={(groups || []) as Array<{ id: string; name: string; day_of_week: string | null; time_slot: string | null }>}
      />
    </div>
  )
}
