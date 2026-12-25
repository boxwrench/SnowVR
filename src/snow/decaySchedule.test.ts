import { describe, expect, it } from 'vitest'
import { createDecaySchedule, stepDecaySchedule } from './decaySchedule'
import { RAISED_SNOW_DECAY_PER_SECOND } from './decaySchedule'

/** Spacing of 16-bit floats from 2 to 4, where the tallest ramps are stored. */
const HALF_FLOAT_STEP = 2 ** -9

describe('snow decay schedule', () => {
  it('never asks the snow texture to store a change it would round away', () => {
    const schedule = createDecaySchedule()
    let ticks = 0
    for (let frame = 0; frame < 72 * 20; frame += 1) {
      stepDecaySchedule(schedule, 1 / 72)
      if (schedule.raisedSeconds === 0) continue
      ticks += 1
      expect(schedule.raisedSeconds * RAISED_SNOW_DECAY_PER_SECOND * 0.15).toBeGreaterThan(HALF_FLOAT_STEP * 3)
    }
    expect(ticks).toBeGreaterThan(5)
  })

  it('accounts for all elapsed time at any refresh rate', () => {
    for (const rate of [20, 72, 120]) {
      const schedule = createDecaySchedule()
      let raised = 0
      let surface = 0
      for (let frame = 0; frame < rate * 30; frame += 1) {
        stepDecaySchedule(schedule, 1 / rate)
        raised += schedule.raisedSeconds
        surface += schedule.surfaceSeconds
      }
      expect(raised).toBeGreaterThan(27.9)
      expect(raised).toBeLessThan(30.01)
      expect(surface).toBeGreaterThan(29.8)
      expect(surface).toBeLessThan(30.01)
    }
  })
})
