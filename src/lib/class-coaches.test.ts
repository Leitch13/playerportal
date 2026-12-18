import { describe, it, expect } from 'vitest'
import { classCoachNames, coachesClassFilter } from './class-coaches'

const coaches = [{ id: 'a', full_name: 'Noah' }, { id: 'b', full_name: 'Tyler' }, { id: 'c', full_name: 'Kyle' }]

describe('classCoachNames', () => {
  it('lead coach only', () => expect(classCoachNames('Kyle', [], coaches)).toBe('Kyle'))
  it('lead plus others', () => expect(classCoachNames('Kyle', ['a', 'b'], coaches)).toBe('Kyle, Noah and Tyler'))
  it('no lead, one other', () => expect(classCoachNames(null, ['a'], coaches)).toBe('Noah'))
  it('nobody', () => expect(classCoachNames(null, null, coaches)).toBeNull())
  it('lead also ticked as other is shown once', () => expect(classCoachNames('Kyle', ['c'], coaches)).toBe('Kyle'))
  it('unknown id is skipped', () => expect(classCoachNames('Kyle', ['zzz'], coaches)).toBe('Kyle'))
})

describe('coachesClassFilter', () => {
  it('matches lead or extra', () => expect(coachesClassFilter('u1')).toBe('coach_id.eq.u1,extra_coach_ids.cs.{u1}'))
})
