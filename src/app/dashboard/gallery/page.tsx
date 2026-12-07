import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { requireFeature } from '@/lib/features'
import PremiumEmptyState, { PremiumHeader } from '../_premium/EmptyState'
import type { UserRole } from '@/lib/types'
import PhotoUploader from './PhotoUploader'
import GalleryGrid from './GalleryGrid'

export default async function GalleryPage() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/auth/signin')
  await requireFeature('photo_gallery')

  const { data: profile } = await supabase
    .from('profiles')
    .select('role, organisation_id')
    .eq('id', user.id)
    .single()

  const role = (profile?.role || 'parent') as UserRole
  const isStaff = role === 'admin' || role === 'coach'
  const orgId = profile?.organisation_id || ''

  // Fetch photos - parents only see visible_to_parents = true
  let query = supabase
    .from('gallery_photos')
    .select('*, group:training_groups(name)')
    .order('created_at', { ascending: false })

  if (!isStaff) {
    query = query.eq('visible_to_parents', true)
  }

  const { data: photos } = await query

  // Fetch groups for uploader
  const { data: groups } = isStaff
    ? await supabase.from('training_groups').select('id, name').order('name')
    : { data: [] }

  return (
    <div className="bg-[#080e18] -m-6 lg:-m-8 p-4 sm:p-6 lg:p-8 min-h-screen text-white">
    <div className="mx-auto max-w-5xl space-y-5">
      <PremiumHeader
        title="Photo Gallery"
        subtitle={isStaff ? 'Photos from sessions. Hidden photos are only seen by staff.' : 'Photos from sessions, shared by your academy.'}
      />

      {isStaff && (
        <PhotoUploader
          groups={groups || []}
          userId={user.id}
          orgId={orgId}
        />
      )}

      {(photos || []).length === 0 ? (
        <PremiumEmptyState
          icon="photo"
          title="No photos yet"
          message={isStaff ? 'Photos you upload will show here.' : 'Photos from sessions will show here once your academy shares them.'}
          action={isStaff ? undefined : { href: '/dashboard/schedule', label: 'View schedule' }}
          testId="gallery-empty"
        />
      ) : (
        <GalleryGrid photos={photos || []} isStaff={isStaff} />
      )}
    </div>
    </div>
  )
}
