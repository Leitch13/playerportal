import { describe, it, expect } from 'vitest'
import { isJoinedStatus, trialFamilyHasJoined } from './trial-joined'

// A tiny stand-in for the Supabase query builder: records filters, returns rows.
function fakeDb(profiles: { id: string; email: string; organisation_id: string }[], subs: { parent_id: string; status: string; organisation_id: string }[]) {
  return {
    from(table: string) {
      const f: Record<string, unknown> = {}
      const q = {
        select() { return q },
        eq(c: string, v: unknown) { f[c] = v; return q },
        ilike(c: string, v: string) { f[c] = v.toLowerCase(); return q },
        in(c: string, v: unknown[]) { f['in:' + c] = v; return q },
        limit() { return q },
        then(res: (r: { data: unknown[] }) => void) {
          if (table === 'profiles') res({ data: profiles.filter(p => p.organisation_id === f.organisation_id && p.email.toLowerCase() === f.email) })
          else res({ data: subs.filter(s => s.organisation_id === f.organisation_id && (f['in:parent_id'] as string[]).includes(s.parent_id) && (f['in:status'] as string[]).includes(s.status)) })
        },
      }
      return q
    },
  } as never
}

describe('a family that has joined gets no "come and join" email', () => {
  it('a converted trial counts as joined', async () => {
    expect(await trialFamilyHasJoined(fakeDb([], []), { converted: true })).toBe(true)
  })
  it('a parent with a live membership at the academy counts as joined', async () => {
    const db = fakeDb([{ id: 'p1', email: 'Parent@Example.com', organisation_id: 'no1' }], [{ parent_id: 'p1', status: 'active', organisation_id: 'no1' }])
    expect(await trialFamilyHasJoined(db, { converted: false, organisation_id: 'no1', parent_email: 'parent@example.com ' })).toBe(true)
  })
  it('a membership at a different academy does not count', async () => {
    const db = fakeDb([{ id: 'p1', email: 'parent@example.com', organisation_id: 'other' }], [{ parent_id: 'p1', status: 'active', organisation_id: 'other' }])
    expect(await trialFamilyHasJoined(db, { converted: false, organisation_id: 'no1', parent_email: 'parent@example.com' })).toBe(false)
  })
  it('a cancelled membership does not count, so they are still invited', async () => {
    const db = fakeDb([{ id: 'p1', email: 'parent@example.com', organisation_id: 'no1' }], [{ parent_id: 'p1', status: 'canceled', organisation_id: 'no1' }])
    expect(await trialFamilyHasJoined(db, { converted: false, organisation_id: 'no1', parent_email: 'parent@example.com' })).toBe(false)
  })
  it('a family with no account yet has not joined', async () => {
    expect(await trialFamilyHasJoined(fakeDb([], []), { converted: false, organisation_id: 'no1', parent_email: 'new@example.com' })).toBe(false)
  })
  it('knows which membership states mean joined', () => {
    for (const s of ['active', 'trialing', 'past_due', 'pending_migration', 'paused']) expect(isJoinedStatus(s)).toBe(true)
    for (const s of ['canceled', 'incomplete_expired', null]) expect(isJoinedStatus(s)).toBe(false)
  })
})
