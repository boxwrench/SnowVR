import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { bakeNow, commitCourse } from '../course/courseMap'
import { COURSE, courseHeight } from '../course/courseProfile'
import { CANYON, MOUNTAIN } from '../course/courses'
import { DT, ride } from '../course/testRide'
import { createGameWorld, resetRun } from '../game/gameWorld'
import { createBoulders, stepBoulders } from './boulders'

const untouched = (x: number, z: number) => courseHeight(x, z)

describe('boulders in the snow walls', () => {
  beforeAll(() => commitCourse(bakeNow(CANYON)))
  afterAll(() => commitCourse(bakeNow(MOUNTAIN)))

  it('are stuck in the face of every wall, some of them right in the way', () => {
    const boulders = createBoulders()
    for (const [near] of COURSE.walls) {
      const here = boulders.filter(({ home }) => Math.abs(home.z - near) < 3)
      expect(here.length).toBeGreaterThanOrEqual(7)
      expect(here.filter(({ home }) => Math.abs(home.x) < 2.5).length).toBeGreaterThanOrEqual(3)
      for (const { home, size } of here) expect(Math.abs(home.y - courseHeight(home.x, home.z))).toBeLessThan(size)
    }
  })

  it('stay put while their snow does', () => {
    const boulders = createBoulders()
    for (let t = 0; t < 3; t += DT) stepBoulders(boulders, untouched, DT)
    for (const { position, home, loose } of boulders) {
      expect(loose).toBe(false)
      expect(position.distanceTo(home)).toBe(0)
    }
  })

  it('fly off when a Push takes the snow away, onward and never back at the rider', () => {
    const world = createGameWorld()
    const [near, far] = COURSE.walls[0]
    ride({ from: near - 20, to: near - 4, speed: 5, casts: [{ at: near - 19, power: 'push' }] }, world)
    const height = (x: number, z: number) => world.surface.getSnowHeight(x, z)
    let highest = 0
    for (let t = 0; t < 6; t += DT) {
      stepBoulders(world.boulders, height, DT)
      for (const { loose, position, home } of world.boulders) {
        if (!loose) continue
        highest = Math.max(highest, position.y - home.y)
        expect(position.z).toBeGreaterThanOrEqual(home.z)
      }
    }
    const loose = world.boulders.filter((one) => one.loose)
    expect(loose.length).toBeGreaterThanOrEqual(3)
    expect(highest).toBeGreaterThan(2)
    for (const { home, position, size } of loose) {
      expect(home.z).toBeLessThan(far)
      // At rest beside the way, not in it.
      expect(Math.abs(position.x)).toBeGreaterThan(4)
      expect(size).toBeGreaterThan(0)
    }
    resetRun(world, 'canyon')
    expect(world.boulders.every((one) => !one.loose && one.position.equals(one.home))).toBe(true)
  })

  it('leave the Big Mountain as it was', () => {
    commitCourse(bakeNow(MOUNTAIN))
    expect(createBoulders()).toHaveLength(0)
    commitCourse(bakeNow(CANYON))
  })
})
