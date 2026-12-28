import { describe, expect, it } from 'vitest'
import { crestLift } from './crestLift'

describe('snow blowing off a crest', () => {
  it('leaves flat ground, even slopes and hollows alone', () => {
    expect(crestLift(() => 3, 0, 0)).toBe(0)
    expect(crestLift((x, z) => x * 0.6 - z * 0.3, 5, 5)).toBe(0)
    expect(crestLift((x) => x * x, 0, 0)).toBe(0)
  })

  it('lifts more from a sharper ridge', () => {
    const ridge = (sharp: number) => (x: number) => -Math.abs(x) * sharp
    expect(crestLift(ridge(0.4), 0, 0)).toBeGreaterThan(0)
    expect(crestLift(ridge(0.8), 0, 0)).toBeGreaterThan(crestLift(ridge(0.4), 0, 0))
    expect(crestLift(ridge(50), 0, 0)).toBe(1)
  })
})
