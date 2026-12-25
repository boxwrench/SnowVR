import { CHARACTERS } from '../character/characters'
import { describe, expect, it } from 'vitest'
import { COURSE } from '../course/courseProfile'
import { ride } from '../course/testRide'
import { createGameWorld } from '../game/gameWorld'
import { createTricks, stepTricks } from '../tricks/tricks'
import { createRider, placeRider, type RiderInput, stepRider } from './riderMotion'

const DT = 1 / 72
const RIDE: RiderInput = { turn: 0, forward: 1, boost: false }
const JUMP: RiderInput = { ...RIDE, jump: true }

function onSnow(speed: number, z = 10) {
  const { rider, surface } = createGameWorld()
  placeRider(rider, surface, 0, z)
  rider.velocity.z = speed
  /** Seconds in the air, and height gained. */
  const leap = (input: RiderInput = JUMP) => {
    const from = rider.position.y
    let highest = 0
    stepRider(rider, input, surface, DT)
    const left = !rider.grounded
    for (let t = 0; t < 3 && !rider.grounded; t += DT) {
      stepRider(rider, RIDE, surface, DT)
      highest = Math.max(highest, rider.position.y - from)
    }
    return { left, seconds: rider.airTime, highest }
  }
  return { rider, surface, leap }
}

describe('jumping', () => {
  it('gets the board well off the snow at once, moving or standing', () => {
    for (const speed of [0, 6, 14]) {
      const { left, seconds, highest } = onSnow(speed).leap()
      expect(left).toBe(true)
      expect(highest).toBeGreaterThan(speed === 14 ? 0.6 : 0.9)
      expect(highest).toBeLessThan(2.2)
      expect(seconds).toBeGreaterThan(0.7)
      expect(seconds).toBeLessThan(1.4)
    }
  })

  it('goes higher for those who jump well', () => {
    const top = (spring: number) => {
      const { rider, surface } = onSnow(10)
      let highest = -Infinity
      const start = rider.position.y
      for (let t = 0; t < 1.5; t += DT) {
        stepRider(rider, { ...RIDE, spring, jump: t === 0 }, surface, DT)
        highest = Math.max(highest, rider.position.y - start)
      }
      return highest
    }
    expect(top(1.2)).toBeGreaterThan(top(1) * 1.25)
  })

  it('happens once, not again in the air', () => {
    const { rider, surface } = onSnow(8)
    stepRider(rider, JUMP, surface, DT)
    for (let t = 0; t < 0.3; t += DT) stepRider(rider, RIDE, surface, DT)
    const rising = rider.velocity.y
    stepRider(rider, JUMP, surface, DT)
    expect(rider.velocity.y).toBeLessThan(rising)
  })

  it('counts when pressed just before landing', () => {
    const { rider, surface } = onSnow(8)
    stepRider(rider, JUMP, surface, DT)
    for (let t = 0; t < 2 && rider.velocity.y > -6; t += DT) stepRider(rider, RIDE, surface, DT)
    stepRider(rider, JUMP, surface, DT)
    let landings = 0
    let leaps = 0
    for (let t = 0; t < 0.4; t += DT) {
      stepRider(rider, RIDE, surface, DT)
      if (rider.event === 'land') landings += 1
      if (rider.event === 'launch') leaps += 1
    }
    expect([landings, leaps]).toEqual([1, 1])
  })

  it('does nothing for a fallen rider', () => {
    const { rider, surface } = onSnow(0)
    rider.fallen = 0.5
    stepRider(rider, JUMP, surface, DT)
    expect(rider.velocity.y).toBe(0)
  })

  it('leaves time for a flip', () => {
    const { rider, surface } = onSnow(10)
    const tricks = createTricks()
    let flips = 0
    for (let t = 0; t < 2; t += DT) {
      stepRider(rider, t === 0 ? JUMP : RIDE, surface, DT)
      stepTricks(tricks, rider, t > 0.1 && t < 0.2, false, DT)
      flips += tricks.landedFlips
    }
    expect(flips).toBe(1)
  })

  it('goes higher from a ramp, within reason', () => {
    const lift = (jump: boolean) => {
      const state = createRider()
      const slope = (_x: number, z: number) => (z < 8 ? Math.max(0, z) * 0.5 : 0)
      const surface = {
        getHeight: slope,
        getNormal: (_x: number, _z: number, out: typeof state.position) => out.set(0, 1, -0.5).normalize(),
        getIce: () => 0, getWetness: () => 0, getPowder: () => 0,
      }
      state.position.set(0, 3.8, 7.6)
      state.velocity.set(0, 0, 14)
      let highest = 0
      for (let t = 0; t < 2; t += DT) {
        stepRider(state, { ...RIDE, jump: jump && t === 0 }, surface, DT)
        highest = Math.max(highest, state.position.y)
      }
      return highest
    }
    expect(lift(true)).toBeGreaterThan(lift(false) + 0.3)
    expect(lift(true)).toBeLessThan(lift(false) + 3)
  })
})

/** However high each character jumps, and however fast they ride. */
/** One character for each way of riding: the others would only repeat the same runs. */
const RIDERS = [...new Map(CHARACTERS.map((one) => [`${one.spring ?? 1} ${one.pace ?? 1}`, one])).values()]

describe.each(RIDERS)('a jump is not a power for the $kind', ({ spring, pace }) => {
  const [near, far] = COURSE.chasms[0]

  const everyStep = (from: number, to: number) => Array.from({ length: (to - from) * 4 }, (_, i) => from + i / 4)

  it.each([6, 14, 22, 28, 34, 42, 47])('cannot clear the big chasm at %i m/s, jumping all the way', (speed) => {
    for (let from = near - 24; from < near - 1; from += 1) {
      const outcome = ride({ from, to: far + 6, speed, boost: true, love: 1, spring, pace, jumps: everyStep(from, far) })
      expect(outcome.falls, `from ${from}`).toBe(1)
    }
  })

  it.each([20, 34, 42, 47])('cannot carry them over the big chasm at %i m/s without jumping either', (speed) => {
    expect(ride({ from: near - 14, to: far + 6, speed, boost: true, love: 1, pace }).falls).toBe(1)
  })

  it.each([-10, -4, 0, 4, 10])('cannot get over the wall, jumping all the way (x = %i)', (x) => {
    for (const love of [0, 1]) {
      const { furthest } = ride({ from: 110, to: 170, x, speed: 25, boost: true, love, spring, pace, jumps: everyStep(110, 170) })
      expect(furthest, `love ${love}`).toBeLessThan(158)
    }
  })
})
