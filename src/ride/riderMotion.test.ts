import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { courseHeight, gullyCentre } from '../course/courseProfile'
import { createGameWorld } from '../game/gameWorld'
import { createRider, placeRider, stepRider, type Ground, type RiderInput, type RiderState } from './riderMotion'

const COAST: RiderInput = { turn: 0, forward: 0, boost: false }
const RIDE: RiderInput = { turn: 0, forward: 1, boost: false }

interface GroundOptions { ice?: number; powder?: number; wetness?: number }

function ground(height: (x: number, z: number) => number, options: GroundOptions = {}): Ground {
  return {
    getHeight: height,
    getNormal: (x, z, target) => target.set(
      height(x - 0.1, z) - height(x + 0.1, z),
      0.2,
      height(x, z - 0.1) - height(x, z + 0.1),
    ).normalize(),
    getIce: () => options.ice ?? 0,
    getWetness: () => options.wetness ?? 0,
    getPowder: () => options.powder ?? 0,
  }
}

function rider(z: number, speed: number, surface: Ground, x = 0): RiderState {
  const state = createRider()
  state.position.set(x, surface.getHeight(x, z, 0), z)
  state.velocity.set(0, 0, speed)
  return state
}

function run(
  state: RiderState,
  input: RiderInput,
  surface: Ground,
  seconds: number,
  watch: (state: RiderState) => boolean | void = () => {},
  dt = 1 / 72,
): void {
  for (let t = 0; t < seconds; t += dt) {
    stepRider(state, input, surface, dt)
    if (watch(state)) return
  }
}

const flat = () => 0
/** A 30 degree ramp 8 m long ending in a drop to level ground. */
const ramp = (_x: number, z: number) => (z > 0 && z < 8 ? z * Math.tan(Math.PI / 6) : 0)

describe('leaving the ground', () => {
  it('flies the ballistic distance from a ramp', () => {
    const surface = ground(ramp)
    const state = rider(6, 0, surface)
    state.velocity.set(0, 16 * Math.sin(Math.PI / 6), 16 * Math.cos(Math.PI / 6))
    let lift = 0
    let from = 0
    let height = 0
    let forward = 0
    run(state, COAST, surface, 4, (s) => {
      if (s.event === 'launch') {
        from = s.position.z
        height = s.position.y
        lift = s.velocity.y
        forward = s.velocity.z
      }
      return s.event === 'land'
    })
    expect(lift).toBeGreaterThan(4)
    const airtime = (lift + Math.sqrt(lift * lift + 2 * 14 * height)) / 14
    const expected = forward * airtime
    expect(state.position.z - from).toBeGreaterThan(expected * 0.95)
    expect(state.position.z - from).toBeLessThan(expected * 1.05)
  })

  it('hugs small ripples at riding speed', () => {
    const surface = ground((_x, z) => Math.sin(z * 1.1) * 0.15)
    const state = rider(0, 11, surface)
    let launches = 0
    run(state, RIDE, surface, 3, (s) => { if (s.event === 'launch') launches += 1 })
    expect(launches).toBe(0)
  })

  it('steers in the air, but less than on snow', () => {
    const air = createRider()
    air.position.set(0, 60, 0)
    air.grounded = false
    air.velocity.set(0, 0, 12)
    const land = rider(0, 12, ground(flat))
    run(air, { ...COAST, turn: 1 }, ground(flat), 0.5)
    run(land, { ...COAST, turn: 1 }, ground(flat), 0.5)
    expect(air.heading).toBeGreaterThan(0.2)
    expect(air.heading).toBeLessThan(land.heading * 0.5)
  })
})

describe('landing', () => {
  function drop(height: number, slope: number): { before: number; state: RiderState } {
    const surface = ground((_x, z) => -z * slope)
    const state = createRider()
    state.grounded = false
    state.position.set(0, height, 0)
    state.velocity.set(0, 0, 14)
    let before = 0
    run(state, COAST, surface, 4, (s) => {
      if (s.event === 'land') return true
      before = Math.hypot(s.velocity.y, s.velocity.z)
    })
    return { before, state }
  }

  it('keeps its speed when the slope matches the fall', () => {
    const { before, state } = drop(0.2, 0.15)
    expect(state.velocity.length()).toBeGreaterThan(before * 0.95)
    expect(state.landingQuality).toBeGreaterThan(0.8)
  })

  it('loses a good part of its speed landing flat from 5 m', () => {
    const { before, state } = drop(5, 0)
    expect(state.velocity.length()).toBeGreaterThan(before * 0.5)
    expect(state.velocity.length()).toBeLessThan(before * 0.75)
    expect(state.landingQuality).toBeLessThan(0.5)
  })
})

describe('walls', () => {
  const wall = (thickness: number) => (_x: number, z: number) => (z > 20 && z < 20 + thickness ? 5 : 0)

  it('stops at a face too steep to climb', () => {
    const steep = ground((_x, z) => Math.max(0, Math.min(6, (z - 20) * 1.5)))
    const state = rider(0, 16, steep)
    run(state, { ...RIDE, boost: true }, steep, 5)
    expect(state.position.z).toBeLessThan(21.5)
  })

  it('climbs a ramp a power can make', () => {
    const slope = Math.tan((36 * Math.PI) / 180)
    const surface = ground((_x, z) => Math.max(0, Math.min(6, (z - 20) * slope)))
    const state = rider(0, 11, surface)
    run(state, RIDE, surface, 5)
    expect(state.position.z).toBeGreaterThan(29)
  })

  it('slides along a wall met at a shallow angle', () => {
    const side = ground((x) => Math.max(0, Math.min(8, (x - 5) * 1.6)))
    const state = rider(0, 0, side)
    state.heading = 0.4
    state.velocity.set(Math.sin(0.4) * 14, 0, Math.cos(0.4) * 14)
    run(state, RIDE, side, 3)
    expect(state.position.x).toBeLessThan(6.5)
    expect(state.position.z).toBeGreaterThan(18)
  })

  it.each([1 / 72, 0.05])('never passes through a thin wall at full speed (dt %f)', (dt) => {
    const surface = ground(wall(1))
    const state = rider(0, 28, surface)
    run(state, { ...RIDE, boost: true }, surface, 3, (s) => {
      s.velocity.z = Math.max(s.velocity.z, 0)
    }, dt)
    expect(state.position.z).toBeLessThan(20.1)
  })
})

describe('gliding', () => {
  const hill = ground((_x, z) => -z * 0.12)

  it('rolls out over a few seconds after the stick is let go', () => {
    const state = rider(0, 12, hill)
    run(state, COAST, hill, 1)
    expect(state.velocity.length()).toBeGreaterThan(6)
    expect(state.velocity.length()).toBeLessThan(9)
    run(state, COAST, hill, 4)
    expect(state.velocity.length()).toBeLessThan(3.5)
  })

  it('goes half as fast for half the stick', () => {
    const state = rider(0, 0, hill)
    run(state, { ...RIDE, forward: 0.5 }, hill, 5)
    expect(state.velocity.length()).toBeGreaterThan(5)
    expect(state.velocity.length()).toBeLessThan(8.5)
  })

  it('rides at the same pace as ever when pushed', () => {
    for (const [boost, pace] of [[false, 13], [true, 20]] as const) {
      const state = rider(0, 0, hill)
      run(state, { ...RIDE, boost }, hill, 6)
      expect(Math.abs(state.velocity.length() - pace)).toBeLessThan(1)
    }
  })

  it('lets a boost fade instead of ending with a jolt', () => {
    const state = rider(0, 18.5, hill)
    run(state, RIDE, hill, 0.5)
    expect(state.velocity.length()).toBeGreaterThan(14.5)
  })

  it('follows the board round a turn and keeps most of its speed', () => {
    const state = rider(0, 12, ground(flat))
    run(state, { ...RIDE, turn: 0.5 }, ground(flat), 1)
    const along = Math.atan2(state.velocity.x, state.velocity.z)
    expect(state.heading - along).toBeLessThan(0.6)
    expect(state.velocity.length()).toBeGreaterThan(9)
  })

  it('stops when the board is turned across or the stick pulled back', () => {
    const across = rider(0, 12, ground(flat))
    across.heading = Math.PI / 2
    run(across, COAST, ground(flat), 1.5)
    expect(across.velocity.length()).toBeLessThan(1.5)
    const braking = rider(0, 12, ground(flat))
    run(braking, { ...COAST, forward: -0.5 }, ground(flat), 0.6)
    expect(braking.velocity.length()).toBeLessThan(2.5)
  })

  it('stands still until asked to go', () => {
    const state = rider(0, 0, hill)
    run(state, COAST, hill, 5)
    expect(state.position.z).toBeLessThan(0.3)
  })
})

describe('surfaces', () => {
  it('is slower in deep powder, but keeps moving', () => {
    const surface = ground(flat, { powder: 1 })
    for (const [boost, least] of [[false, 6.5], [true, 9.5]] as const) {
      const state = rider(0, 0, surface)
      run(state, { ...RIDE, boost }, surface, 3)
      expect(state.velocity.length()).toBeGreaterThan(least)
      expect(state.velocity.length()).toBeLessThan(11)
    }
  })

  it('glides over powder that has been frozen', () => {
    const surface = ground(flat, { powder: 1, ice: 1 })
    const state = rider(0, 8, surface)
    run(state, RIDE, surface, 2)
    expect(state.velocity.length()).toBeGreaterThan(14)
  })
})

describe('love', () => {
  const pace = (love: number, boost: boolean) => {
    const surface = ground(flat)
    const state = rider(0, 0, surface)
    run(state, { ...RIDE, boost, love }, surface, 6)
    return state.velocity.length()
  }
  it('some characters are simply faster', () => {
    const speed = (pace: number) => {
      const surface = ground(flat)
      const state = rider(0, 0, surface)
      run(state, { ...COAST, forward: 1, pace }, surface, 8)
      return state.velocity.length()
    }
    expect(speed(1.1)).toBeGreaterThan(speed(1) * 1.07)
    expect(speed(1.1)).toBeLessThan(speed(1) * 1.13)
  })

  const leap = (love: number) => {
    const surface = ground(ramp)
    const state = rider(5, 20, surface)
    let highest = 0
    run(state, { ...COAST, love }, surface, 4, (s) => {
      highest = Math.max(highest, s.position.y)
      return s.event === 'land'
    })
    return highest - ramp(0, 7.99)
  }

  it('makes the board faster, by a quarter at most', () => {
    for (const boost of [false, true]) {
      expect(pace(0.5, boost)).toBeGreaterThan(pace(0, boost) * 1.08)
      expect(pace(1, boost) / pace(0, boost)).toBeGreaterThan(1.2)
      expect(pace(1, boost) / pace(0, boost)).toBeLessThan(1.27)
    }
  })

  it('makes jumps higher', () => {
    expect(leap(0.5)).toBeGreaterThan(leap(0) * 1.15)
    expect(leap(1)).toBeGreaterThan(leap(0) * 1.35)
    expect(leap(1)).toBeLessThan(leap(0) * 1.6)
  })
})

describe('mishaps', () => {
  const chasm = ground((_x, z) => (z > 320 && z < 342 ? -17 : 0))

  it('returns to the near edge about a second after falling in', () => {
    const state = rider(300, 11, chasm)
    let fellAt = -1
    let backAt = -1
    let t = 0
    run(state, RIDE, chasm, 8, (s) => {
      t += 1 / 72
      if (s.event === 'fall') fellAt = t
      if (s.event === 'respawn') backAt = t
      return backAt > 0
    })
    expect(fellAt).toBeGreaterThan(0)
    expect(backAt - fellAt).toBeLessThan(1.1)
    expect(state.position.z).toBeGreaterThan(300)
    expect(state.position.z).toBeLessThan(315)
    expect(state.position.y).toBeCloseTo(0, 1)
    expect(state.velocity.length()).toBe(0)
  })

  it('goes back for another try after a jump that hits the far wall', () => {
    const course = ground((x, z) => courseHeight(x, z))
    for (const below of [1, 2, 3, 4, 5]) {
      const state = rider(310, 0, course)
      state.checkpoint.copy(state.position)
      state.position.set(0, courseHeight(0, 345) - below, 338)
      state.velocity.set(0, -4, 17)
      state.grounded = false
      let returned = false
      run(state, RIDE, course, 3, (s) => {
        returned ||= s.event === 'respawn'
      })
      expect(returned || state.position.z > 343, `${below} m short, left at z ${state.position.z}`).toBe(true)
    }
  })

  it('is lifted, not fired, by ground rising underneath', () => {
    let time = 0
    const rising = ground(() => Math.min(6, time * 12))
    const state = rider(0, 11, rising)
    let fastest = 0
    run(state, RIDE, rising, 2, (s) => {
      time += 1 / 72
      fastest = Math.max(fastest, s.velocity.y)
      expect(s.position.y).toBeGreaterThanOrEqual(rising.getHeight(s.position.x, s.position.z, 0) - 0.3)
    })
    expect(fastest).toBeLessThanOrEqual(9)
  })

  it('stays inside the run', () => {
    const state = rider(0, 0, ground(flat))
    state.heading = Math.PI / 2
    run(state, { ...RIDE, boost: true }, ground(flat), 8)
    expect(state.position.x).toBeLessThanOrEqual(56)
  })

  it('never produces a broken number from a stalled frame', () => {
    const state = rider(0, 11, ground(flat))
    for (const dt of [0, 5, 0]) stepRider(state, RIDE, ground(flat), dt)
    expect(new THREE.Vector3().copy(state.position).toArray().every(Number.isFinite)).toBe(true)
  })
})

describe('waiting behind the menu', () => {
  const world = createGameWorld()

  it.each([[0, 2], [0, 14], [40, 14], [110, 14], [176, 10], [240, 10], [300, 5], [400, 20]])(
    'comes to a full stop on the mountain, and stays there (z = %i, %i m/s)', (z, speed) => {
      const { rider: state, surface } = world
      placeRider(state, surface, gullyCentre(z), z)
      state.velocity.z = speed
      const wait = (seconds: number) => {
        for (let t = 0; t < seconds; t += 1 / 72) stepRider(state, { ...COAST, brake: 3 }, surface, 1 / 72)
      }
      wait(4)
      const stopped = state.position.z
      expect(state.velocity.length()).toBe(0)
      wait(20)
      expect(state.position.z).toBeCloseTo(stopped, 3)
    })
})
