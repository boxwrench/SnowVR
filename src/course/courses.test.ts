import { beforeAll, describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { createGameWorld } from '../game/gameWorld'
import { createRider, placeRider, stepRider } from '../ride/riderMotion'
import { createSceneryGeometry, SCENERY_KINDS } from '../scenery/sceneryGeometry'
import { SCENERY, solidsOf } from '../scenery/sceneryLayout'
import { ANIMAL_KINDS, createAnimals, stepAnimals } from '../scenery/herd'
import { airAt, createAir } from '../scenery/zoneAir'
import { FollowTrail } from '../penguins/followTrail'
import { createFlock, recordTrail, stepFlock } from '../penguins/flock'
import { bakeNow, commitCourse, COURSE_MAP } from './courseMap'
import { chasmDepth, COURSE, courseHeight, gullyCentre } from './courseProfile'
import { BOWL, CANYON, GLACIER, type Course, MONSTER, WOODS } from './courses'
import { DT, IDLE, ride } from './testRide'
import { createTricks, stepTricks } from '../tricks/tricks'
import { levelOf } from '../levels/levels'
import { CHARACTERS } from '../character/characters'

const height = (x: number, z: number) => courseHeight(x, z)

describe.each([['Powder Bowl', BOWL], ['Pillow Woods', WOODS], ['Boulder Canyon', CANYON], ['Glacier Gulch', GLACIER], ['The Snow Monster', MONSTER]] as const)('%s', (_, course: Course) => {
  beforeAll(() => {
    const map = COURSE_MAP
    commitCourse(bakeNow(course))
    // Same array, so whatever draws it need not be rebuilt.
    expect(COURSE_MAP).toBe(map)
    expect(COURSE).toBe(course)
  })

  it('lets nobody over a chasm without a power', () => {
    for (const [near, far] of course.chasms) {
      for (const speed of [6, 14, 22]) {
        expect(ride({ from: near - 14, to: far + 6, speed, boost: true }).falls, `z ${near} at ${speed}`).toBe(1)
      }
    }
  })

  it('has chasms that a learned power crosses, with a run-up or from a standstill after a fall', () => {
    for (const [near, far] of course.chasms) {
      if (course === WOODS) {
        for (const from of [near - 24, near - 6.5]) {
          const bridge = ride({ from, to: far + 6, paint: { power: 'freeze', from, to: far } })
          expect(bridge, `ice from ${from}`).toMatchObject({ arrived: true, falls: 0 })
        }
        continue
      }
      for (const boost of [false, true]) {
        const run = ride({ from: near - 28, to: far + 6, speed: 11, boost, casts: [{ at: near - 26, power: 'raise' }] })
        expect(run, `z ${near}, boost ${boost}`).toMatchObject({ arrived: true, falls: 0 })
      }
      const again = ride({ from: near - 6.5, to: far + 6, boost: true, casts: [{ at: near - 6.5, power: 'raise' }] })
      expect(again, `z ${near} from the brink`).toMatchObject({ arrived: true, falls: 0 })
    }
  })

  it('has walls that stop everyone without a power, however fast or eager', () => {
    for (const [i, [near, far]] of course.walls.entries()) {
      // On the ground behind the last wall, not on top of it.
      const from = Math.max(near - 26, (course.walls[i - 1]?.[1] ?? -Infinity) + 6)
      for (const { kind, spring, pace, glide } of CHARACTERS.filter((one) => one.spring || one.pace || one.glide || one.stars === 0)) {
        for (const x of [-8, 0, 8]) {
          const jumps = Array.from({ length: 80 }, (_, i) => near - 40 + i * 0.5)
          const { furthest } = ride({ from, to: far + 8, x, speed: 18, boost: true, love: 1, spring, pace, glide, jumps, seconds: 5 })
          expect(furthest, `${kind} at the wall at ${near}, x ${x}`).toBeLessThan(far)
        }
      }
    }
  }, 60000)

  it('has walls that one Push opens, with a run-up or from a standstill, and that a ramp clears', () => {
    for (const [near, far] of course.walls) {
      const push = (from: number, speed: number) =>
        ride({ from, to: far + 10, speed, casts: [{ at: from + 1, power: 'push' }] }).arrived
      expect(push(near - 22, 11), `run at ${near}`).toBe(true)
      expect(push(near - 6, 0), `standing at ${near}`).toBe(true)
      expect(ride({ from: near - 22, to: far + 10, speed: 3, casts: [{ at: near - 21, power: 'raise' }] }).arrived, `ramp at ${near}`).toBe(true)
    }
  })

  it('throws the rider off its jumps, and lets them down on snow', () => {
    for (const { z } of course.kickers) {
      const jump = ride({ from: z - 24, to: z + 26, speed: 13 })
      expect(jump, `z ${z}`).toMatchObject({ arrived: true, falls: 0 })
      expect(jump.airborne, `z ${z}`).toBeGreaterThan(0.45)
    }
  })

  it('leaves the riding line clear', () => {
    for (const item of SCENERY) {
      for (const { x, z, radius } of solidsOf(item)) {
        expect(Math.abs(x - gullyCentre(z)) - radius, `${item.kind} at ${x}, ${z}`).toBeGreaterThanOrEqual(7)
        expect(chasmDepth(x, z)).toBe(0)
      }
    }
  })

  it('is full of things, without overloading a headset', () => {
    let total = 0
    for (const kind of SCENERY_KINDS) {
      const geometry = createSceneryGeometry(kind)
      total += SCENERY.filter((item) => item.kind === kind).length * (geometry.attributes.position.count / 3)
    }
    expect(total).toBeLessThan(120000)
    expect(SCENERY.filter(({ kind }) => kind === 'pine').length).toBeGreaterThanOrEqual(150)
  })

  it('has three lost penguins and a tape that must be looked for, and can be reached', () => {
    const lost = course.birds.filter(({ joinsAt }) => joinsAt === 'lost')
    expect(course.birds).toHaveLength(12)
    expect(lost).toHaveLength(3)
    for (const { x, z } of [...lost, course.tape]) {
      expect(Math.abs(x)).toBeGreaterThan(20)
      const goal = new THREE.Vector2(gullyCentre(z) + x, z)
      const { rider, surface } = createGameWorld()
      placeRider(rider, surface, gullyCentre(z - 24), z - 24)
      let nearest = Infinity
      for (let t = 0; t < 14; t += DT) {
        const wanted = Math.atan2(goal.x - rider.position.x, goal.y - rider.position.z)
        const off = Math.atan2(Math.sin(wanted - rider.heading), Math.cos(wanted - rider.heading))
        stepRider(rider, { turn: THREE.MathUtils.clamp(off * 3, -1, 1), forward: 0.6, boost: false }, surface, DT)
        nearest = Math.min(nearest, Math.hypot(goal.x - rider.position.x, goal.y - rider.position.z))
      }
      expect(nearest, `at ${x}, ${z}`).toBeLessThan(2)
    }
  })

  it('brings nine penguins along by themselves, and the lost ones only when fetched', () => {
    const flock = createFlock(height)
    const trail = new FollowTrail()
    const rider = createRider()
    const travel = (visit: boolean) => {
      for (let z = 0; z <= 412; z += 14 * DT) {
        const near = visit && course.birds.find((bird) => bird.joinsAt === 'lost' && Math.abs(bird.z - z) < 6)
        const x = gullyCentre(z) + (near ? near.x : 0)
        rider.position.set(x, height(x, z), z)
        recordTrail(trail, rider)
        stepFlock(flock, rider, trail, DT, height)
      }
      return flock.following
    }
    expect(travel(false)).toBe(9)
    expect(travel(true)).toBe(12)
  })

  it('has animals that keep to the side', () => {
    const animals = createAnimals(height)
    expect(ANIMAL_KINDS.map((kind) => animals.filter((animal) => animal.kind === kind).length)).toEqual([5, 6, 4, 5, 1])
    const rider = new THREE.Vector3()
    for (let t = 0; t < 45; t += 1 / 30) {
      rider.set(gullyCentre(t * 10), 0, t * 10)
      stepAnimals(animals, rider, 1 / 30, height)
      for (const { kind, position } of animals) {
        if (kind === 'eagle') continue
        expect(Math.abs(position.x - gullyCentre(position.z)), kind).toBeGreaterThan(6)
        if (kind !== 'hare') expect(chasmDepth(position.x, position.z), kind).toBe(0)
      }
    }
  })

  it('has air that changes too gradually to notice', () => {
    const near = createAir()
    const far = createAir()
    for (let z = -60; z < 540; z += 1) {
      airAt(z, near)
      airAt(z + 1, far)
      for (const key of ['horizon', 'zenith', 'shade'] as const) {
        for (const channel of ['r', 'g', 'b'] as const) {
          expect(Math.abs(near[key][channel] - far[key][channel])).toBeLessThan(0.02)
        }
      }
    }
  })
})

describe('the whole of', () => {
  it.each([[BOWL, 60], [WOODS, 60], [CANYON, 60], [GLACIER, 60], [MONSTER, 60]] as const)('a level can be ridden with what was learned so far (%#)', (course, limit) => {
    commitCourse(bakeNow(course))
    const icy = course === WOODS
    const run = ride({
      from: 0,
      to: course.finishZ,
      seconds: limit,
      casts: icy ? [] : [
        ...course.chasms.map(([near]) => ({ at: near - 26, power: 'raise' as const })),
        ...course.walls.map(([near]) => ({ at: near - 14, power: 'push' as const })),
      ].sort((a, b) => a.at - b.at),
      paint: course === GLACIER ? course.gullies.map(([from, to]) => ({ power: 'carve' as const, from: from - 4, to: to - 6 })) : icy ? [...course.powders, ...course.chasms].map(([from, to]) => ({ power: 'freeze' as const, from: from - 10, to })).sort((a, b) => a.from - b.from) : [],
    })
    expect(run).toMatchObject({ arrived: true, falls: 0 })
    console.log(`${course.id}: ${run.seconds.toFixed(0)} s, ${run.airborne.toFixed(1)} s in the air`)
  })
})

describe('the trick star of', () => {
  it.each([[BOWL, 'bowl'], [WOODS, 'woods'], [CANYON, 'canyon'], [GLACIER, 'glacier'], [MONSTER, 'monster']] as const)('a level can be landed off a ramp (%#)', (course, id) => {
    commitCourse(bakeNow(course))
    const { flips, spins } = levelOf(id).trick
    const world = createGameWorld()
    const { rider, surface, shapes, snow, caster, aim } = world
    const tricks = createTricks()
    placeRider(rider, surface, 0, 0)
    rider.velocity.z = 11
    aim.set(0, 0, 14)
    caster.fire('raise', 1, rider, aim)
    const landed = { flips: 0, spins: 0 }
    for (let t = 0; t < 6; t += DT) {
      shapes.step(DT)
      snow.update(DT, IDLE, 0.15, shapes.active)
      stepRider(rider, { turn: 0, forward: 1, boost: false }, surface, DT)
      // A press soon after take-off, held.
      const held = !rider.grounded && rider.airTime > 0.1
      stepTricks(tricks, rider, held && flips > 0, held && spins > 0, DT)
      landed.flips = Math.max(landed.flips, tricks.landedFlips)
      landed.spins = Math.max(landed.spins, tricks.landedSpins)
    }
    expect(landed.flips).toBeGreaterThanOrEqual(flips)
    expect(landed.spins).toBeGreaterThanOrEqual(spins)
  })
})
