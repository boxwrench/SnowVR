import { describe, expect, it } from 'vitest'
import { createRumble, stepRumble } from './rumble'

describe('the rumble in the hands', () => {
  const feel = (danger: number, seconds = 2) => {
    const rumble = createRumble()
    let pulses = 0
    let strongest = 0
    for (let t = 0; t < seconds; t += 1 / 72) {
      const strength = stepRumble(rumble, { danger, catches: 0, roars: 0 }, 1 / 72)
      if (strength > 0) pulses += 1
      strongest = Math.max(strongest, strength)
    }
    return { pulses, strongest }
  }

  it('is a heartbeat: none far away, then quicker and stronger', () => {
    expect(feel(0.2).pulses).toBe(0)
    const near = feel(0.5)
    const closest = feel(0.95)
    expect(near.pulses).toBeGreaterThan(1)
    expect(closest.pulses).toBeGreaterThan(near.pulses)
    expect(closest.strongest).toBeGreaterThan(near.strongest)
    expect(closest.strongest).toBeLessThanOrEqual(0.7)
  })

  it('gives one good thump for being caught', () => {
    const rumble = createRumble()
    expect(stepRumble(rumble, { danger: 0, catches: 1, roars: 0 }, 1 / 72)).toBe(1)
    expect(stepRumble(rumble, { danger: 0, catches: 1, roars: 0 }, 1 / 72)).toBe(0)
    // A new run counts from nothing again.
    expect(stepRumble(rumble, { danger: 0, catches: 0, roars: 0 }, 1 / 72)).toBe(0)
  })
})
