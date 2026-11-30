import type { SupabaseClient } from '@supabase/supabase-js'

/**
 * Has this trial family already joined the academy?
 *
 * The after-trial emails ("Did X enjoy it?", "Would X like to keep going?")
 * must never ask a family to join when they already have. 29 Nov 2026: a parent
 * signed their child up the morning after the trial and was still
 * sent "Would <child> like to keep going?" with a join link the next day.
 *
 * Two signals, either one means joined:
 *   1. the trial row is marked converted (set when the joining link is paid);
 *   2. the parent's email has a live membership at that academy (catches
 *      families who joined through the booking page or another route).
 */

export const JOINED_SUBSCRIPTION_STATUSES = ['active', 'trialing', 'past_due', 'pending_migration', 'paused'] as const

export function isJoinedStatus(status: string | null | undefined): boolean {
  return !!status && (JOINED_SUBSCRIPTION_STATUSES as readonly string[]).includes(status)
}

export async function trialFamilyHasJoined(
  supabase: SupabaseClient,
  trial: { converted?: boolean | null; organisation_id?: string | null; parent_email?: string | null },
): Promise<boolean> {
  if (trial.converted) return true
  if (!trial.organisation_id || !trial.parent_email) return false

  const { data: parents } = await supabase
    .from('profiles')
    .select('id')
    .eq('organisation_id', trial.organisation_id)
    .ilike('email', trial.parent_email.trim())
  const ids = (parents || []).map((p: { id: string }) => p.id)
  if (!ids.length) return false

  const { data: subs } = await supabase
    .from('subscriptions')
    .select('status')
    .eq('organisation_id', trial.organisation_id)
    .in('parent_id', ids)
    .in('status', JOINED_SUBSCRIPTION_STATUSES as unknown as string[])
    .limit(1)
  return (subs || []).some((s: { status: string }) => isJoinedStatus(s.status))
}
