import { describe, expect, it } from 'vitest'
import { COURSE } from '../course/courseProfile'
import { createFlock } from '../penguins/flock'
import { createRider } from '../ride/riderMotion'
import { createCallouts, stepCallouts, type Callout } from './callouts'

const DT = 1 / 72

function game() {
  const rider = createRider()
  const flock = createFlock(() => 0)
  const callouts = createCallouts()
  const step = (seconds = DT) => {
    for (let t = 0; t < seconds; t += DT) {
      stepCallouts(callouts, rider, flock, DT)
      rider.event = 'none'
    }
    return callouts.age < DT * 1.5 ? callouts.showing : null
  }
  step()
  const land = (airTime: number, landingQuality = 1): Callout | null => {
    Object.assign(rider, { event: 'land', airTime, landingQuality })
    return step()
  }
  return { rider, flock, callouts, step, land }
}

describe('callouts', () => {
  it('praise a real jump landed well, never the same way twice running', () => {
    const { land, step } = game()
    const first = land(0.9)
    step(3)
    const second = land(0.9)
    expect(first).not.toBeNull()
    expect(second).not.toBeNull()
    expect(second).not.toBe(first)
  })

  it('stay quiet for hops and clumsy landings', () => {
    const { land } = game()
    expect(land(0.3)).toBeNull()
    expect(land(1.2, 0.2)).toBeNull()
  })

  it('mark a fall, new friends, the wall, the chasm and the village', () => {
    const { rider, flock, step } = game()
    rider.event = 'fall'
    expect(step()).toBe('WIPEOUT!')
    step(3)
    flock.following = 1
    expect(step()).toBe('BFFs 4EVER!')
    for (const [z, callout] of [
      [COURSE.wall[1] + 3, 'BOOYAH!'], [COURSE.chasm[1] + 4, 'COWABUNGA!'], [420, 'AWESOME!'],
    ] as const) {
      step(3)
      rider.position.z = z
      expect(step()).toBe(callout)
    }
  })

  it('do not pile up, and go away', () => {
    const { rider, flock, callouts, step } = game()
    flock.following = 1
    step(0.2)
    rider.event = 'fall'
    expect(step()).toBeNull()
    expect(callouts.showing).toBe('BFFs 4EVER!')
    step(3)
    expect(callouts.showing).toBeNull()
  })

  it('come round again on the next run, but not for being carried to the top', () => {
    const { rider, callouts, step } = game()
    rider.position.z = COURSE.wall[1] + 3
    step(3)
    const { count } = callouts
    rider.position.z = 0
    step(3)
    expect(callouts.count).toBe(count)
    rider.position.z = COURSE.wall[1] + 3
    expect(step()).toBe('BOOYAH!')
  })
})
