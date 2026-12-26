import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { CHARACTERS } from '../character/characters'
import { bakeNow, commitCourse } from '../course/courseMap'
import { COURSE, gullyCentre } from '../course/courseProfile'
import { MONSTER, MOUNTAIN } from '../course/courses'
import { DT, IDLE, ride } from '../course/testRide'
import { createGameWorld, type GameWorld, resetRun } from '../game/gameWorld'
import { placeRider, stepRider } from '../ride/riderMotion'
import { windowCentreFor } from '../snow/snowWindow'
import { stepChase } from './chase'

/** Rides on by itself, holding the stick as far forward as told. */
function roll(world: GameWorld, seconds: number, forward: (t: number) => number, watch: () => void = () => {}): void {
  const { rider, surface, snow, shapes } = world
  for (let t = 0; t < seconds; t += DT) {
    const ahead = gullyCentre(rider.position.z + 10) - rider.position.x
    const turn = THREE.MathUtils.clamp((Math.atan2(ahead, 10) - rider.heading) * 3, -1, 1)
    shapes.step(DT)
    snow.scrollTo(windowCentreFor(rider.position.z, snow.centreZ))
    snow.update(DT, IDLE, 0.15, shapes.active)
    stepRider(rider, { turn, forward: forward(t), boost: false }, surface, DT)
    stepChase(world, DT)
    watch()
  }
}

const at = (z: number): GameWorld => {
  const world = createGameWorld()
  placeRider(world.rider, world.surface, gullyCentre(z), z)
  return world
}

/** Everything a good player casts on the way down. */
const CASTS = [
  { at: 96, power: 'raise' as const }, { at: 188, power: 'push' as const },
  { at: 302, power: 'raise' as const }, { at: 356, power: 'push' as const },
]

describe('the snow monster', () => {
  beforeAll(() => commitCourse(bakeNow(MONSTER)))
  afterAll(() => commitCourse(bakeNow(MOUNTAIN)))

  it('sleeps beside the run until somebody comes, then wakes with a roar', () => {
    const world = at(0)
    roll(world, 4, () => 0)
    expect(world.chase.stage).toBe('asleep')
    expect(Math.abs(COURSE.monster!.sleeps.x)).toBeGreaterThan(11)
    placeRider(world.rider, world.surface, 0, COURSE.monster!.sleeps.z - 18)
    roll(world, 1.5, () => 0)
    expect(world.chase.stage).toBe('waking')
    expect(world.chase.roars).toBe(1)
    // Somebody who stops to look is left alone.
    roll(world, 15, () => 0)
    expect(world.chase.catches).toBe(0)
  })

  it('never catches a steady rider, whoever they are', () => {
    for (const { kind, pace, spring, model } of CHARACTERS) {
      if (!model) continue
      const world = createGameWorld()
      const run = ride({ from: 0, to: COURSE.finishZ, seconds: 60, casts: [...CASTS], pace, spring }, world)
      expect(run, kind).toMatchObject({ arrived: true, falls: 0 })
      expect(world.chase.catches, kind).toBe(0)
      expect(world.chase.stage, kind).toBe('friend')
    }
  }, 60000)

  it('comes and goes, so that a good ride is a thrill and not a drone', () => {
    const world = at(210)
    const felt: number[] = []
    roll(world, 9, () => 1, () => { if (world.chase.stage === 'chasing') felt.push(world.chase.danger) })
    expect(Math.max(...felt)).toBeGreaterThan(0.45)
    expect(Math.max(...felt) - Math.min(...felt)).toBeGreaterThan(0.2)
  })

  it('lets a rider with no powers through the deep snow, only just', () => {
    const world = createGameWorld()
    let closest = Infinity
    placeRider(world.rider, world.surface, 0, 40)
    roll(world, 12, () => (world.rider.position.z < 98 ? 1 : 0.4), () => {
      if (world.rider.position.z < 98) closest = Math.min(closest, world.chase.gap)
    })
    expect(world.rider.position.z).toBeGreaterThan(98)
    expect(closest).toBeGreaterThan(3)
    expect(closest).toBeLessThan(25)
  })

  it('catches whoever stops, once, and gently: they are put back where they were and it waits for them', () => {
    const world = at(58)
    roll(world, 0.6, () => 1)
    let z = 0
    let first = 0
    let t = 0
    roll(world, 30, () => 0, () => {
      t += DT
      if (world.chase.catches > 0 && first === 0) {
        first = t
        z = world.rider.position.z
      }
    })
    expect(world.chase.catches).toBe(1)
    // Long enough to notice and get going.
    expect(first).toBeGreaterThan(4)
    expect(first).toBeLessThan(14)
    expect(world.chase.waiting).toBe(true)
    expect(world.rider.fallen).toBe(0)
    expect(Math.abs(world.rider.position.z - z)).toBeLessThan(2)
    // And then they get away.
    const before = world.rider.position.z
    roll(world, 3.5, () => 1)
    expect(world.chase.waiting).toBe(false)
    expect(world.chase.catches).toBe(1)
    expect(world.rider.position.z).toBeGreaterThan(before + 15)
  })

  it('goes easier on somebody each time it catches them', () => {
    const world = at(215)
    const times: number[] = []
    let since = 0
    for (let i = 0; i < 3; i += 1) {
      const { catches } = world.chase
      placeRider(world.rider, world.surface, gullyCentre(215), 215)
      roll(world, 0.8, () => 1)
      since = 0
      while (world.chase.catches === catches && since < 40) {
        roll(world, DT, () => 0)
        since += DT
      }
      times.push(since)
      roll(world, 1.2, () => 0)
    }
    expect(times[2]).toBeGreaterThan(times[0] * 1.15)
  })

  it('trips over whatever a power left behind', () => {
    const tripped = (cast: boolean) => {
      const world = at(215)
      roll(world, 0.5, () => 1)
      if (cast) world.caster.fire('push', 1, world.rider, world.aim.set(0, 0, 235))
      const start = world.chase.catches
      let t = 0
      while (world.chase.catches === start && t < 40) {
        roll(world, DT, () => (t < 1 ? 1 : 0))
        t += DT
      }
      return { t, stumbles: world.chase.stumbles }
    }
    const plain = tripped(false)
    const cast = tripped(true)
    expect(plain.stumbles).toBe(0)
    expect(cast.stumbles).toBe(1)
    expect(cast.t).toBeGreaterThan(plain.t + 0.8)
  })

  it('bursts out behind each wall, where it can be blasted, and nobody is chased while they think', () => {
    for (const near of COURSE.monster!.bursts) {
      const world = at(near - 25)
      ride({ from: near - 25, to: near - 18, speed: 10 }, world)
      expect(world.chase.stage).toBe('ahead')
      expect(world.chase.face.z).toBeGreaterThan(near + 6)
      placeRider(world.rider, world.surface, 0, near - 10)
      roll(world, 15, () => 0)
      expect(world.chase.catches).toBe(0)
      expect(world.chase.danger).toBeLessThan(0.05)
      const run = ride({ from: near - 16, to: near + 24, casts: [{ at: near - 15, power: 'push' }] }, world)
      expect(run.arrived).toBe(true)
      expect(world.chase.hits).toBe(1)
      expect(world.chase.stage).toBe('chasing')
      expect(world.chase.gap).toBeGreaterThan(25)
    }
  })

  it('can be passed by a ramp too, and is after them again', () => {
    const near = COURSE.monster!.bursts[0]
    const world = createGameWorld()
    expect(ride({ from: near - 40, to: near + 24, speed: 6, casts: [{ at: near - 22, power: 'raise' }] }, world).arrived).toBe(true)
    expect(world.chase).toMatchObject({ stage: 'chasing', hits: 0 })
  })

  it('leaves time to fetch the lost penguins and the tape', () => {
    const lost = [...COURSE.birds.filter(({ joinsAt }) => joinsAt === 'lost'), COURSE.tape]
    for (const { x, z } of lost) {
      const world = at(z > 134 ? Math.max(z - 24, 137) : z - 24)
      const { rider, surface } = world
      const goals = [new THREE.Vector2(x, z), new THREE.Vector2(0, z + 14)]
      for (let t = 0; t < 14 && goals.length > 0; t += DT) {
        const goal = goals[0]
        const wanted = Math.atan2(goal.x - rider.position.x, goal.y - rider.position.z)
        const off = Math.atan2(Math.sin(wanted - rider.heading), Math.cos(wanted - rider.heading))
        stepRider(rider, { turn: THREE.MathUtils.clamp(off * 3, -1, 1), forward: 0.8, boost: false }, surface, DT)
        stepChase(world, DT)
        if (Math.hypot(goal.x - rider.position.x, goal.y - rider.position.z) < 2.5) goals.shift()
      }
      expect(goals, `${x}, ${z}`).toHaveLength(0)
      expect(world.chase.catches, `${x}, ${z}`).toBe(0)
    }
  })

  it('gives a rider who fell into a chasm time to begin again', () => {
    const [near] = COURSE.chasms[0]
    const world = at(near - 22)
    roll(world, 14, () => 1)
    expect(world.chase.catches).toBe(0)
  })

  it('never holds anybody up for good, even someone who dawdles all the way', () => {
    const world = at(0)
    const { rider, caster, aim } = world
    const walls = COURSE.walls.map(([near]) => near)
    for (let i = 0; i < 260 && rider.position.z < COURSE.finishZ; i += 1) {
      // Off and on, a few seconds at a time, at walking pace.
      roll(world, 1, (t) => ((i + t) % 7 < 5 ? 0.55 : 0), () => {
        const { x, z } = rider.position
        aim.set(gullyCentre(z + 14), 0, z + 14)
        if (COURSE.chasms.some(([near, far]) => z > near - 10 && z < far)) caster.paint('freeze', rider, aim)
        else caster.release()
        if (walls.length > 0 && z > walls[0] - 9) {
          walls.shift()
          caster.fire('push', 1, rider, aim.setX(x))
        }
      })
    }
    expect(rider.position.z).toBeGreaterThanOrEqual(COURSE.finishZ - 1)
  }, 60000)

  it('is a friend in the end, and asleep again for the next run', () => {
    const world = at(COURSE.monster!.friend.z - 40)
    roll(world, 2, () => 0.5)
    expect(world.chase.stage).toBe('friend')
    roll(world, 20, () => 0)
    expect(world.chase.catches).toBe(0)
    resetRun(world, 'monster')
    expect(world.chase).toMatchObject({ stage: 'asleep', catches: 0, hits: 0, stumbles: 0, danger: 0 })
  })

  it('lives nowhere else', () => {
    commitCourse(bakeNow(MOUNTAIN))
    const world = at(100)
    roll(world, 2, () => 1)
    expect(world.chase).toMatchObject({ stage: 'none', danger: 0 })
    commitCourse(bakeNow(MONSTER))
  })
})
