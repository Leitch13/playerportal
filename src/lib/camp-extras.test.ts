import { describe, it, expect } from 'vitest'
import { campExtrasOffered, campExtrasCharge, formatExtraTime, bookingExtrasLine } from './camp-extras'

const camp = { early_dropoff_time: '08:00', early_dropoff_price: 10, late_pickup_time: '17:00', late_pickup_price: '7.50' }

describe('camp extras', () => {
  it('a camp with nothing set offers nothing', () => {
    expect(campExtrasOffered({})).toEqual({ early: null, late: null })
    expect(campExtrasOffered({ early_dropoff_price: 10 })).toEqual({ early: null, late: null })
    expect(campExtrasOffered({ early_dropoff_time: '08:00' })).toEqual({ early: null, late: null })
  })
  it('charges price x days for what was ticked', () => {
    expect(campExtrasCharge(camp, { early: true }, 3)).toEqual({ early: true, late: false, amount: 30 })
    expect(campExtrasCharge(camp, { early: true, late: true }, 5)).toEqual({ early: true, late: true, amount: 87.5 })
  })
  it('never charges an extra the camp does not offer', () => {
    expect(campExtrasCharge({ early_dropoff_time: '08:00', early_dropoff_price: 10 }, { late: true }, 5)).toEqual({ early: false, late: false, amount: 0 })
  })
  it('only a real true counts as a tick', () => {
    expect(campExtrasCharge(camp, { early: 'true', late: 1 }, 5).amount).toBe(0)
  })
  it('no days, no charge', () => {
    expect(campExtrasCharge(camp, { early: true }, 0)).toEqual({ early: false, late: false, amount: 0 })
  })
  it('formats times', () => {
    expect(formatExtraTime('08:00')).toBe('8am')
    expect(formatExtraTime('17:30')).toBe('5:30pm')
    expect(formatExtraTime('12:00')).toBe('12pm')
  })
  it('writes the email line', () => {
    expect(bookingExtrasLine(camp, { early_dropoff: true, late_pickup: true })).toBe('Early drop-off from 8am · Stay later until 5pm')
    expect(bookingExtrasLine(camp, {})).toBeNull()
  })
})
