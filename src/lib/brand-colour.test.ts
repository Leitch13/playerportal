import { describe, it, expect } from 'vitest'
import { brandOnDark, brightness } from './brand-colour'

describe('brandOnDark', () => {
  it('black becomes white (23 Academy)', () => expect(brandOnDark('#000000')).toBe('#ffffff'))
  it('near-black becomes white', () => expect(brandOnDark('#111827')).toBe('#ffffff'))
  it('a normal colour is kept', () => expect(brandOnDark('#38B6FF')).toBe('#38B6FF'))
  it('a strong red is kept', () => expect(brandOnDark('#d32f2f')).toBe('#d32f2f'))
  it('navy is lifted', () => expect(brandOnDark('#0b1f4b')).toBe('#ffffff'))
  it('empty uses the default', () => expect(brandOnDark(null)).toBe('#4ecde6'))
  it('rubbish uses the default', () => expect(brandOnDark('blue')).toBe('#4ecde6'))
  it('white stays white', () => expect(brandOnDark('#fff')).toBe('#fff'))
  it('brightness of black is 0', () => expect(brightness('#000')).toBe(0))
})
