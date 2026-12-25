import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { createGameWorld, type GameWorld } from '../game/gameWorld'
import { placeRider, stepRider } from '../ride/riderMotion'
import { createShape, type PowerId } from '../snow/snowShape'
import { windowCentreFor } from '../snow/snowWindow'
import { COURSE, courseHeight, gullyCentre } from './courseProfile'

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
  /** How much the rescued penguins help, 0 to 1. */
  love?: number
  /** Presses jump again on every landing. */
  hopping?: boolean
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
    stepRider(rider, { turn, forward: 1, boost: plan.boost ?? false, love: plan.love, jump: plan.hopping }, surface, DT)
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

  it('slows a rider with no power, without trapping them', () => {
    const { arrived, seconds } = ride({ from: from - 5, to, speed: 12, seconds: 25 })
    expect(arrived).toBe(true)
    expect(seconds).toBeGreaterThan(6.5)
    expect(seconds).toBeLessThan(10)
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

  it('still needs a power, however many penguins help', () => {
    expect(ride({ from: 110, to: 170, boost: true, speed: 25, love: 1 }).furthest).toBeLessThan(158)
  })

  it.each([-10, -4, 0, 4, 10])('cannot be hopped over (x = %i)', (x) => {
    for (const love of [0, 1]) {
      const { furthest } = ride({ from: 110, to: 170, x, boost: true, speed: 25, love, hopping: true })
      expect(furthest, `love ${love}`).toBeLessThan(158)
    }
  })

  it('cannot be climbed by weaving at its foot', () => {
    const world = createGameWorld()
    const { rider, surface } = world
    let furthest = 0
    for (let pattern = 0; pattern < 120; pattern += 1) {
      placeRider(rider, surface, -9 + (pattern % 7) * 3, 146)
      const period = 0.4 + (pattern % 12) * 0.2
      const swing = 0.35 + (pattern % 10) * 0.07
      for (let t = 0; t < 14; t += DT) {
        const turn = Math.sin((t / period) * Math.PI) > 0 ? swing : -swing
        stepRider(rider, { turn, forward: 1, boost: pattern % 2 === 0 }, surface, DT)
        // Always coming back to face the wall.
        rider.heading = THREE.MathUtils.clamp(rider.heading, -1.35, 1.35)
        furthest = Math.max(furthest, rider.position.z)
      }
    }
    expect(furthest).toBeLessThan(158)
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

  it('can be ridden without a power, only slower', () => {
    const plain = ride({ from, to, speed: entry, seconds: 30 })
    const carved = ride({ from, to, speed: entry, paint: { power: 'carve', from, to } })
    expect(plain.arrived).toBe(true)
    expect(plain.seconds).toBeLessThan(16)
    expect(plain.seconds).toBeGreaterThan(carved.seconds * 1.1)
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

  it.each([20, 34, 42])('still needs a power with every penguin helping, at %i m/s', (speed) => {
    expect(ride({ from: near - 14, to: far + 6, speed, boost: true, love: 1 }).falls).toBe(1)
  })

  it.each([6, 14, 22, 28, 34, 42])('cannot be hopped over at %i m/s, wherever the hop starts', (speed) => {
    for (let from = near - 24; from < near - 1; from += 1) {
      expect(ride({ from, to: far + 6, speed, boost: true, love: 1, hopping: true }).falls, `from ${from}`).toBe(1)
    }
  })

  it.each([0.5, 1])('can be jumped off a ramp and landed with help %f', (love) => {
    const outcome = ride({
      from: 292, to: far + 6, speed: 11, boost: true, love, casts: [{ at: 294, power: 'raise' }],
    })
    expect(outcome).toMatchObject({ arrived: true, falls: 0 })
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

describe('a hole of the rider\'s own making', () => {
  /** Carves side by side until the bottom is wide, with steep banks all round. */
  const dig = (world: GameWorld, x: number, z: number, heading: number) => {
    const { snow, shapes } = world
    snow.scrollTo(windowCentreFor(z, snow.centreZ))
    for (const turn of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      const direction = heading + turn
      shapes.add(createShape('carve', x + Math.sin(direction) * 2, z + Math.cos(direction) * 2, direction + Math.PI / 2, 1))
      for (let t = 0; t < 0.7; t += DT) {
        shapes.step(DT)
        snow.update(DT, IDLE, 0.15, shapes.active)
      }
    }
  }
  const escape = (world: GameWorld, x: number, z: number, heading: number, seconds: number) => {
    const { rider, surface } = world
    placeRider(rider, surface, x, z)
    rider.heading = heading
    for (let t = 0; t < seconds; t += DT) stepRider(rider, { turn: 0, forward: 1, boost: false }, surface, DT)
    return Math.hypot(rider.position.x - x, rider.position.z - z)
  }

  it.each([[0, 40], [gullyCentre(210), 210], [gullyCentre(285), 285]])('can always be ridden out of (x %d, z %d)', (x, z) => {
    for (let turn = 0; turn < 8; turn += 1) {
      // Across or down the run: straight uphill may be too steep by itself.
      const heading = -Math.PI / 2 + (turn / 7) * Math.PI
      const world = createGameWorld()
      dig(world, x, z, 0.4 * turn)
      expect(escape(world, x, z, heading, 5), `heading ${heading.toFixed(2)}`).toBeGreaterThan(5)
    }
  })

  // Found by playing: jerky steering and an aim that lags behind the turn.
  it.each([[0.0172, 18, 0.5], [0.0122, 18, 0.5], [0.0172, 15, 0.4], [0.02, 12, 0.2], [0.0135, 9, 0.7]])(
    'never holds a clumsy player in the gully (frame %d s, aim %d m, lag %d s)', (dt, reach, lag) => {
      const world = createGameWorld()
      const { rider, surface, snow, shapes, caster, aim } = world
      const { position } = rider
      placeRider(rider, surface, gullyCentre(176), 176)
      let view = 0
      for (let t = 0; t < 22 && position.z < 296; t += dt) {
        const ahead = 8 + rider.velocity.length() * 0.35
        const off = Math.atan2(gullyCentre(position.z + ahead) - position.x, ahead) - rider.heading
        view += (rider.heading - view) * (1 - Math.exp(-dt / lag))
        aim.set(position.x + Math.sin(view) * reach, 0, position.z + Math.cos(view) * reach)
        if (position.z >= 178 && position.z < 284) caster.paint('carve', rider, aim)
        else caster.release()
        shapes.step(dt)
        snow.scrollTo(windowCentreFor(position.z, snow.centreZ))
        snow.update(dt, IDLE, 0.15, shapes.active)
        stepRider(rider, { turn: Math.abs(off) > 0.06 ? Math.sign(off) : 0, forward: 1, boost: true }, surface, dt)
      }
      expect(position.z).toBeGreaterThanOrEqual(296)
    })

  it('does not make the rock beside it climbable', () => {
    const z = 210
    const x = gullyCentre(z) + 8
    const world = createGameWorld()
    dig(world, x, z, 0)
    escape(world, x, z, Math.PI / 2, 5)
    expect(Math.abs(world.rider.position.x - gullyCentre(world.rider.position.z))).toBeLessThan(16)
  })
})

describe('the edges of the world', () => {
  it('never saves a place to return to inside the chasm', () => {
    const world = createGameWorld()
    const { rider, surface } = world
    let deepest = 0
    for (let x = -40; x <= 40; x += 2) {
      for (const z of [310, 318, 324, 330, 336, 341, 343, 345, 347, 349]) {
        // Resting on whatever is there, as a rider who hit the far face does.
        placeRider(rider, surface, x, z)
        rider.checkpoint.set(0, courseHeight(0, 300), 300)
        stepRider(rider, { turn: 0, forward: 0, boost: false }, surface, DT)
        const { checkpoint } = rider
        const rim = Math.min(courseHeight(checkpoint.x, 300), courseHeight(checkpoint.x, 362))
        if (checkpoint.z !== 300) deepest = Math.max(deepest, rim - checkpoint.y)
      }
    }
    expect(deepest).toBeLessThan(3)
  })

  it('stops the rider before the snow runs out, uphill and down', () => {
    const world = createGameWorld()
    const { rider, surface } = world
    for (const [z, heading] of [[0, Math.PI], [500, 0]]) {
      placeRider(rider, surface, 0, z)
      rider.heading = heading
      for (let t = 0; t < 20; t += DT) stepRider(rider, { turn: 0, forward: 1, boost: true }, surface, DT)
      expect(rider.position.z).toBeGreaterThan(COURSE.startZ + 2)
      expect(rider.position.z).toBeLessThan(COURSE.endZ - 2)
    }
  })
})
