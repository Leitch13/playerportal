// More than one coach on a class (migration 131, 18 Dec 2026).
// training_groups.coach_id is the lead coach; extra_coach_ids are the others.

/** "Sam, Noah and Tyler" — the lead coach first, then the others by the order they were added. */
export function classCoachNames(
  leadName: string | null,
  extraIds: string[] | null | undefined,
  coaches: { id: string; full_name: string | null }[],
): string | null {
  const byId = new Map(coaches.map((c) => [c.id, c.full_name || '']))
  const names = [leadName, ...(extraIds || []).map((id) => byId.get(id) || '')].filter((n): n is string => !!n)
  const unique = [...new Set(names)]
  if (unique.length === 0) return null
  if (unique.length === 1) return unique[0]
  return `${unique.slice(0, -1).join(', ')} and ${unique[unique.length - 1]}`
}

/** PostgREST filter: classes this person coaches, as lead or as one of the others. */
export function coachesClassFilter(userId: string): string {
  return `coach_id.eq.${userId},extra_coach_ids.cs.{${userId}}`
}
