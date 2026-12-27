import { describe, expect, it } from 'vitest'
import { CHARACTERS } from '../character/characters'
import { COURSE } from '../course/courseProfile'
import { createFlock } from '../penguins/flock'
import { createRider } from '../ride/riderMotion'
import { createTricks } from '../tricks/tricks'
import { CALLOUTS, createCallouts, stepCallouts, type Callout } from './callouts'

const DT = 1 / 72

function game() {
  const rider = createRider()
  const flock = createFlock(() => 0)
  const callouts = createCallouts()
  const tricks = createTricks()
  const step = (seconds = DT) => {
    for (let t = 0; t < seconds; t += DT) {
      stepCallouts(callouts, rider, flock, tricks, DT)
      rider.event = 'none'
      tricks.landedFlips = tricks.landedSpins = 0
    }
    return callouts.age < DT * 1.5 ? callouts.showing : null
  }
  step()
  const land = (airTime: number, landingQuality = 1): Callout | null => {
    Object.assign(rider, { event: 'land', airTime, landingQuality })
    return step()
  }
  /** Rides the last few metres to a place, having been carried to just before it. */
  const reach = (z: number): Callout | null => {
    rider.position.z = z - 4
    step(3)
    rider.position.z = z
    return step()
  }
  return { rider, flock, callouts, tricks, step, land, reach }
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
    const { rider, flock, step, reach } = game()
    rider.event = 'fall'
    expect(step()).toBe('WIPEOUT!')
    step(3)
    flock.following = 1
    expect(step()).toBe('BFFs 4EVER!')
    for (const [z, callout] of [
      [COURSE.walls[0][1] + 3, 'BOOYAH!'], [COURSE.chasms[0][1] + 4, 'COWABUNGA!'], [420, 'AWESOME!'],
    ] as const) {
      expect(reach(z)).toBe(callout)
    }
  })

  it('always praise a trick, even over another callout or a rough landing', () => {
    const { callouts, tricks, land, step } = game()
    const trick = (flips: number, spins: number) => {
      Object.assign(tricks, { landedFlips: flips, landedSpins: spins })
      return land(0.4, 0.1)
    }
    expect(trick(1, 0)).toBe('BACKFLIP!')
    expect(callouts.forTrick).toBe(true)
    expect(['RADICAL!', 'GNARLY!', 'TUBULAR!']).toContain(trick(0, 1))
    expect(trick(0, 1)).toBe('360 SPIN!')
    expect(trick(2, 0)).toBe('DOUBLE TROUBLE!')
    expect(trick(1, 1)).toBe('STELLAR!')
    step(3)
    land(0.9)
    expect(callouts.forTrick).toBe(false)
  })

  it('call a big trick by the name of what that rider does, every other time', () => {
    const names = CHARACTERS.map(({ signature }) => {
      const { rider, flock, callouts, tricks } = game()
      const land = () => {
        tricks.landedFlips = 2
        stepCallouts(callouts, rider, flock, tricks, DT, null, 0, signature)
        return callouts.showing
      }
      const name = land()
      expect(land()).toBe('DOUBLE TROUBLE!')
      expect(land()).toBe(name)
      return name
    })
    expect(names).toEqual(['BELLY SLIDE!', 'BATON TWIRL!', 'KICKFLIP!', 'AIR GUITAR!', 'HANDSTAND!', 'HELICOPTER!'])
    // They are drawn in two columns.
    expect(CALLOUTS.length % 2).toBe(0)
  })

  it('announce a star over anything else', () => {
    const { rider, flock, callouts, tricks } = game()
    const say = (star: 'tape' | 'penguins') => {
      stepCallouts(callouts, rider, flock, tricks, DT, star)
      return callouts.showing
    }
    expect(say('tape')).toBe('MIXTAPE!')
    expect(say('penguins')).toBe('ALL STARS!')
  })

  it('cheer for a rolling boulder that was blasted', () => {
    const { rider, flock, callouts, tricks } = game()
    stepCallouts(callouts, rider, flock, tricks, DT, null, 1)
    expect(callouts.showing).toBe('BOOYAH!')
    const { count } = callouts
    for (let t = 0; t < 3; t += DT) stepCallouts(callouts, rider, flock, tricks, DT, null, 1)
    expect(callouts.count).toBe(count)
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
    const { rider, callouts, step, reach } = game()
    reach(COURSE.walls[0][1] + 3)
    step(3)
    const { count } = callouts
    rider.position.z = 0
    step(3)
    expect(callouts.count).toBe(count)
    expect(reach(COURSE.walls[0][1] + 3)).toBe('BOOYAH!')
  })

  it('do not praise a rider for being set down past a chasm', () => {
    const { rider, step } = game()
    rider.position.z = COURSE.chasms[0][1] + 8
    expect(step()).toBeNull()
  })
})
