import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { createGameWorld, type GameWorld } from '../game/gameWorld'
import { placeRider, stepRider } from '../ride/riderMotion'
import type { PowerId } from '../snow/snowShape'
import { windowCentreFor } from '../snow/snowWindow'
import { COURSE, gullyCentre } from './courseProfile'

const DT = 1 / 72
const IDLE = {
  pos: new THREE.Vector3(999, 999, 1),
  depth: 0, berm: 0, ice: 0, wetness: 0, affectsRide: false, maxDepression: 1, maxBerm: 1,
}

interface Stroke {
  power: PowerId
  from: number
  to: number
}

interface Plan {
  from: number
  to: number
  x?: number
  speed?: number
  boost?: boolean
  seconds?: number
  /** Sized casts, made as the rider passes each z. */
  casts?: { at: number; power: PowerId }[]
  /** Held from the first z to the second. */
  paint?: Stroke | Stroke[]
}

interface Outcome {
  arrived: boolean
  seconds: number
  furthest: number
  falls: number
  exitSpeed: number
  /** Seconds off the ground. */
  airborne: number
}

/** A steady player: holds forward and steers for the middle of the run. */
export function ride(plan: Plan, world: GameWorld = createGameWorld()): Outcome {
  const { rider, surface, snow, shapes, ribbon, caster, aim } = world
  placeRider(rider, surface, plan.x ?? gullyCentre(plan.from), plan.from)
  rider.velocity.z = plan.speed ?? 0
  const casts = [...(plan.casts ?? [])]
  const strokes = [plan.paint ?? []].flat()
  const outcome: Outcome = { arrived: false, seconds: 0, furthest: plan.from, falls: 0, exitSpeed: 0, airborne: 0 }
  while (outcome.seconds < (plan.seconds ?? 20)) {
    outcome.seconds += DT
    const { position } = rider
    const ahead = 8 + rider.velocity.length() * 0.35
    const wanted = Math.atan2((plan.x ?? gullyCentre(position.z + ahead)) - position.x, ahead)
    const turn = THREE.MathUtils.clamp((wanted - rider.heading) * 3, -1, 1)
    // Points where they are going, as people do.
    aim.set(position.x + Math.sin(wanted) * 14, 0, position.z + Math.cos(wanted) * 14)
    if (casts.length > 0 && position.z >= casts[0].at) caster.fire(casts.shift()!.power, 1, rider, aim)
    const paint = strokes.find(({ from, to }) => position.z >= from && position.z < to)
    if (paint) caster.paint(paint.power, rider, aim)
    else caster.release()

    shapes.step(DT)
    snow.scrollTo(windowCentreFor(position.z, snow.centreZ))
    snow.update(DT, IDLE, 0.15, shapes.active)
    ribbon.step(DT)
    stepRider(rider, { turn, forward: 1, boost: plan.boost ?? false }, surface, DT)
    if (!rider.grounded) outcome.airborne += DT
    if (rider.event === 'fall') outcome.falls += 1
    outcome.furthest = Math.max(outcome.furthest, position.z)
    if (outcome.falls > 0) break
    if (position.z >= plan.to) {
      outcome.arrived = true
      break
    }
  }
  outcome.exitSpeed = Math.hypot(rider.velocity.x, rider.velocity.z)
  return outcome
}

describe('deep powder', () => {
  const [from, to] = COURSE.powder

  it('swallows a rider who has no answer to it', () => {
    const { arrived, seconds } = ride({ from: from - 5, to, speed: 14, seconds: 25 })
    expect(arrived ? seconds : Infinity).toBeGreaterThan(18)
  })

  it('is crossed quickly on ice', () => {
    const outcome = ride({ from: from - 5, to, speed: 10, paint: { power: 'freeze', from: from - 5, to } })
    expect(outcome.arrived).toBe(true)
    expect(outcome.seconds).toBeLessThan(6)
  })
})

describe('the wall', () => {
  it.each([-10, -4, 0, 4, 10])('stops everyone without a power (x = %i)', (x) => {
    for (const boost of [false, true]) {
      const { furthest } = ride({ from: 110, to: 170, x, boost, speed: 20 })
      expect(furthest, `boost ${boost}`).toBeLessThan(158)
    }
  })

  it('is opened by Push, from a run-up or from a standstill at its foot', () => {
    expect(ride({ from: 110, to: 172, speed: 12, casts: [{ at: 122, power: 'push' }] }).arrived).toBe(true)
    expect(ride({ from: 143, to: 172, casts: [{ at: 143, power: 'push' }] }).arrived).toBe(true)
  })

  it('is cleared by a ramp', () => {
    expect(ride({ from: 128, to: 172, speed: 3, casts: [{ at: 129, power: 'raise' }] }).arrived).toBe(true)
  })
})

describe('the gully', () => {
  const [from, to] = COURSE.gully
  /** Ordinary cruising speed. */
  const entry = 11

  it('bogs down a rider who ploughs through it', () => {
    const { arrived, seconds } = ride({ from, to, speed: entry, seconds: 30 })
    expect(arrived ? seconds : Infinity).toBeGreaterThan(20)
    const { exitSpeed } = ride({ from, to: 240, speed: entry, seconds: 30 })
    expect(exitSpeed).toBeLessThan(entry * 0.6)
  })

  it('is fast along a carved channel', () => {
    const outcome = ride({ from, to, speed: entry, paint: { power: 'carve', from, to } })
    expect(outcome.arrived).toBe(true)
    expect(outcome.seconds).toBeLessThan(13)
    expect(outcome.exitSpeed).toBeGreaterThan(entry * 0.85)
  })
})

describe('the chasm', () => {
  const [near, far] = COURSE.chasm

  it.each([6, 14, 22, 28, 34])('cannot be jumped unaided at %i m/s', (speed) => {
    const outcome = ride({ from: near - 14, to: far + 6, speed, boost: true })
    expect(outcome.falls).toBe(1)
  })

  it('can be jumped off a ramp with boost', () => {
    const outcome = ride({
      from: 292, to: far + 6, speed: 11, boost: true, casts: [{ at: 294, power: 'raise' }],
    })
    expect(outcome).toMatchObject({ arrived: true, falls: 0 })
  })

  it.each([0, 8, 20])('can be bridged with ice, arriving at %i m/s', (speed) => {
    const outcome = ride({
      from: near - 14, to: far + 6, speed, paint: { power: 'freeze', from: near - 14, to: far },
    })
    expect(outcome).toMatchObject({ arrived: true, falls: 0 })
  })

  it.each([300, 306, 312])('is a smooth ride over ice frozen from z = %i', (from) => {
    const outcome = ride({ from, to: far + 6, paint: { power: 'freeze', from, to: far } })
    expect(outcome.arrived).toBe(true)
    expect(outcome.airborne).toBeLessThan(0.3)
  })

  it('can be saved in mid-air by freezing after a slow jump', () => {
    const outcome = ride({
      from: 285,
      to: far + 6,
      speed: 8,
      casts: [{ at: 285, power: 'raise' }],
      paint: { power: 'freeze', from: near + 1, to: far },
    })
    expect(outcome).toMatchObject({ arrived: true, falls: 0 })
  })
})

describe('the whole run', () => {
  it('goes from the summit to the village using all four powers', () => {
    const [bog, bogEnd] = COURSE.powder
    const [bends, bendsEnd] = COURSE.gully
    const [near, far] = COURSE.chasm
    const outcome = ride({
      from: 0,
      to: COURSE.finishZ,
      boost: true,
      seconds: 90,
      casts: [{ at: 128, power: 'push' }, { at: 296, power: 'raise' }],
      paint: [
        { power: 'freeze', from: bog - 5, to: bogEnd },
        { power: 'carve', from: bends, to: bendsEnd },
        { power: 'freeze', from: near + 2, to: far },
      ],
    })
    expect(outcome).toMatchObject({ arrived: true, falls: 0 })
    expect(outcome.seconds).toBeLessThan(60)
  })
})
