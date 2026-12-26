import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { bakeNow, commitCourse } from '../course/courseMap'
import { canyonHalfWidth, canyonWall, COURSE, coursePowder, gullyCentre } from '../course/courseProfile'
import { CANYON, MOUNTAIN } from '../course/courses'
import { DT, ride } from '../course/testRide'
import { createGameWorld, resetRun } from '../game/gameWorld'
import { placeRider } from '../ride/riderMotion'
import { createRollers, stepRollers } from './rollers'

describe('boulders that roll down the run', () => {
  beforeAll(() => commitCourse(bakeNow(CANYON)))
  afterAll(() => commitCourse(bakeNow(MOUNTAIN)))

  const first = () => COURSE.rollers![0].z
  const alone = (z: number, seconds: number, watch: (world: ReturnType<typeof createGameWorld>) => void = () => {}) => {
    const world = createGameWorld()
    placeRider(world.rider, world.surface, gullyCentre(z), z)
    for (let t = 0; t < seconds; t += DT) {
      stepRollers(world, DT)
      watch(world)
    }
    return world
  }

  it('wait on the rim until somebody comes', () => {
    expect(COURSE.rollers!.length).toBeGreaterThanOrEqual(5)
    const world = alone(first() - 60, 3)
    expect(world.rollers.list.every(({ stage }) => stage === 'waiting')).toBe(true)
  })

  it('come down ahead, stay between the rocks, and stop beside the way', () => {
    let lowest = Infinity
    const world = alone(first() - 14, 40, ({ rollers, surface }) => {
      const { position, size, stage } = rollers.list[0]
      if (stage === 'waiting') return
      lowest = Math.min(lowest, position.y - surface.getSnowHeight(position.x, position.z) - size * 0.5)
      if (stage === 'rolling') expect(canyonWall(position.x, position.z)).toBeLessThan(0.3)
    })
    const { stage, position } = world.rollers.list[0]
    expect(lowest).toBeGreaterThan(0)
    expect(stage).toBe('resting')
    const aside = Math.abs(position.x - gullyCentre(position.z))
    expect(aside).toBeGreaterThan(4)
    expect(aside).toBeLessThan(canyonHalfWidth(position.z) + 1)
    expect(world.rollers.thuds).toBe(1)
  })

  it('slow down whoever runs into them, without ever making them fall', () => {
    const [from, to] = COURSE.gullies[0]
    const world = createGameWorld()
    const run = ride({ from: from - 4, to: to + 4, speed: 12, seconds: 40 }, world)
    expect(run).toMatchObject({ arrived: true, falls: 0 })
    expect(world.rollers.bumps).toBeGreaterThanOrEqual(1)
    expect(world.rollers.smashed).toBe(0)
  })

  it('fly out of the way of a Push, which makes the gorge quicker', () => {
    const [from, to] = COURSE.gullies[0]
    const plain = ride({ from: from - 4, to: to + 4, speed: 12, seconds: 40 })
    const world = createGameWorld()
    const casts = Array.from({ length: Math.floor((to - from) / 8) }, (_, i) => ({ at: from + i * 8, power: 'push' as const }))
    const blasting = ride({ from: from - 4, to: to + 4, speed: 12, seconds: 40, casts }, world)
    expect(blasting.arrived).toBe(true)
    expect(world.rollers.smashed).toBeGreaterThanOrEqual(3)
    expect(world.rollers.bumps).toBeLessThanOrEqual(1)
    expect(blasting.seconds).toBeLessThan(plain.seconds)
  })

  it('leave a rider alone who goes over them', () => {
    const world = alone(first() - 14, 4)
    const { position } = world.rollers.list[0]
    world.rider.position.copy(position)
    world.rider.position.y += 4
    world.rider.velocity.set(0, 0, 15)
    stepRollers(world, DT)
    expect(world.rollers.bumps).toBe(0)
    expect(world.rider.velocity.z).toBe(15)
    world.rider.position.copy(position)
    stepRollers(world, DT)
    expect(world.rollers.bumps).toBe(1)
    expect(world.rider.velocity.z).toBeLessThan(9)
  })

  it('are back on the rim for the next run', () => {
    const world = alone(first() - 14, 4)
    resetRun(world, 'canyon')
    expect(world.rollers.list.every(({ stage }) => stage === 'waiting')).toBe(true)
    expect(world.rollers).toMatchObject({ bumps: 0, smashed: 0, thuds: 0 })
  })

  it('live in a winding gorge of firm snow, and only on this course', () => {
    const [from, to] = COURSE.gullies[0]
    const line = Array.from({ length: to - from }, (_, i) => gullyCentre(from + i))
    expect(Math.max(...line)).toBeGreaterThan(8)
    expect(Math.min(...line)).toBeLessThan(-8)
    expect(coursePowder(0, (from + to) / 2)).toBe(0)
    commitCourse(bakeNow(MOUNTAIN))
    expect(createRollers().list).toHaveLength(0)
    commitCourse(bakeNow(CANYON))
  })
})
