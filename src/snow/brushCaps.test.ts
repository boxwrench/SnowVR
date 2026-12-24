import { describe, expect, it } from 'vitest'
import { applyCapped } from './brushCaps'

describe('capped brush stamping', () => {
  it('stops at the cap however hard it is stamped', () => {
    expect(applyCapped(0, 0.5, 0.2)).toBe(0.2)
  })

  it('accumulates normally below the cap', () => {
    expect(applyCapped(0.1, 0.05, 0.2)).toBeCloseTo(0.15)
  })

  it('never erases a taller shape made by a spell', () => {
    expect(applyCapped(0.8, 0.5, 0.2)).toBe(0.8)
  })
})
