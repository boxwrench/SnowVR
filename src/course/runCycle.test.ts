import { describe, expect, it } from 'vitest'
import { COURSE } from './courseProfile'
import { createRunCycle, stepRunCycle } from './runCycle'

function play(seconds: number, z: number, skip = false, cycle = createRunCycle()) {
  let restarts = 0
  let opaqueAtRestart = 0
  for (let t = 0; t < seconds; t += 1 / 72) {
    stepRunCycle(cycle, 1 / 72, z, skip)
    if (cycle.restartNow) {
      restarts += 1
      opaqueAtRestart = cycle.opacity
    }
  }
  return { cycle, restarts, opaqueAtRestart }
}

describe('run cycle', () => {
  it('stays clear while riding', () => {
    const { cycle, restarts } = play(20, 300)
    expect(restarts).toBe(0)
    expect(cycle.opacity).toBe(0)
  })

  it('restarts once, behind a full fade, after resting at the village', () => {
    const { restarts, opaqueAtRestart } = play(8, COURSE.finishZ + 5)
    expect(restarts).toBe(1)
    expect(opaqueAtRestart).toBe(1)
    expect(play(5, COURSE.finishZ + 5).restarts).toBe(0)
  })

  it('restarts sooner on boost, but not by a boost still held on arrival', () => {
    expect(play(0.8, COURSE.finishZ + 5, true).restarts).toBe(0)
    expect(play(3, COURSE.finishZ + 5, true).restarts).toBe(1)
  })
})
