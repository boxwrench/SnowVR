import { describe, expect, it } from 'vitest'
import { createGlow, stepGlow } from './castGlow'

const DT = 1 / 72
const caster = (casts: number, lastPower: 'raise' | 'push' | 'carve' | 'freeze') => ({ casts, lastPower })

describe('the glow of a cast on the penguin', () => {
  it('is absent until a power is used', () => {
    const glow = createGlow()
    stepGlow(glow, caster(0, 'raise'), false, DT)
    expect(glow.energy).toBe(0)
  })

  it('flares at once in the colours of the power, then dies away', () => {
    const glow = createGlow()
    stepGlow(glow, caster(1, 'carve'), false, DT)
    expect(glow).toMatchObject({ power: 'carve', energy: 1, age: 0 })
    for (let t = 0; t < 1.2; t += DT) stepGlow(glow, caster(1, 'carve'), false, DT)
    expect(glow.energy).toBe(0)
  })

  it('burns steadily while a stroke is painted', () => {
    const glow = createGlow()
    let least = 1
    for (let i = 1; i < 200; i += 1) {
      stepGlow(glow, caster(Math.ceil(i / 20), 'carve'), false, DT)
      least = Math.min(least, glow.energy)
    }
    expect(least).toBeGreaterThan(0.6)
    // One long flame, not a new one for every piece of the stroke.
    expect(glow.age).toBeGreaterThan(2)
  })

  it('starts afresh for each burst, and goes out in a fall', () => {
    const glow = createGlow()
    stepGlow(glow, caster(1, 'push'), false, DT)
    for (let t = 0; t < 0.4; t += DT) stepGlow(glow, caster(1, 'push'), false, DT)
    stepGlow(glow, caster(2, 'push'), false, DT)
    expect(glow.age).toBe(0)
    stepGlow(glow, caster(2, 'push'), true, DT)
    expect(glow.energy).toBe(0)
  })
})
