import { describe, expect, it } from 'vitest'
import { createDecaySchedule, stepDecaySchedule } from './decaySchedule'
import { RAISED_SNOW_DECAY_PER_SECOND } from './decaySchedule'

/** Spacing of 16-bit floats just below 1, the coarsest the snow texture gets. */
const HALF_FLOAT_STEP = 2 ** -11

describe('snow decay schedule', () => {
  it('never asks the snow texture to store a change it would round away', () => {
    const schedule = createDecaySchedule()
    let ticks = 0
    for (let frame = 0; frame < 720; frame += 1) {
      stepDecaySchedule(schedule, 1 / 72)
      if (schedule.raisedSeconds === 0) continue
      ticks += 1
      expect(schedule.raisedSeconds * RAISED_SNOW_DECAY_PER_SECOND * 0.15).toBeGreaterThan(HALF_FLOAT_STEP * 4)
    }
    expect(ticks).toBeGreaterThan(5)
  })

  it('accounts for all elapsed time at any refresh rate', () => {
    for (const rate of [20, 72, 120]) {
      const schedule = createDecaySchedule()
      let raised = 0
      let surface = 0
      for (let frame = 0; frame < rate * 10; frame += 1) {
        stepDecaySchedule(schedule, 1 / rate)
        raised += schedule.raisedSeconds
        surface += schedule.surfaceSeconds
      }
      expect(raised).toBeGreaterThan(8.9)
      expect(raised).toBeLessThan(10.01)
      expect(surface).toBeGreaterThan(9.8)
      expect(surface).toBeLessThan(10.01)
    }
  })
})
