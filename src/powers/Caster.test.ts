import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { COURSE } from '../course/courseProfile'
import { IceRibbon } from '../ride/IceRibbon'
import { createRider, type RiderState } from '../ride/riderMotion'
import { RideSurface } from '../ride/RideSurface'
import { ShapeQueue } from '../snow/ShapeQueue'
import { RideableDeformationField } from '../snow/RideableDeformationField'
import type { PowerId, SnowShape } from '../snow/snowShape'
import { Caster } from './Caster'

function setup(z: number, speed = 0) {
  const snow = new RideableDeformationField()
  const ribbon = new IceRibbon()
  const surface = new RideSurface(snow, ribbon)
  const added: SnowShape[] = []
  const queue = new ShapeQueue()
  const add = queue.add.bind(queue)
  queue.add = (shape) => { added.push({ ...shape }); return add(shape) }
  const rider: RiderState = createRider()
  rider.position.set(0, surface.getHeight(0, z, Infinity), z)
  rider.velocity.set(0, 0, speed)
  const caster = new Caster(queue, ribbon, surface)
  return { snow, ribbon, surface, added, rider, caster, shapes: queue }
}

const aimAt = (rider: RiderState, metres: number) =>
  new THREE.Vector3(rider.position.x, rider.position.y, rider.position.z + metres)

describe('placing ramps and shockwaves', () => {
  it('lines them up with travel, far enough ahead to react', () => {
    for (const power of ['raise', 'push'] as PowerId[]) {
      const { rider, caster, added } = setup(20, 12)
      rider.heading = 0.4
      caster.fire(power, 1, rider, aimAt(rider, 2))
      const [shape] = added
      expect(shape.heading).toBeCloseTo(0.4)
      const distance = Math.hypot(shape.x - rider.position.x, shape.z - rider.position.z)
      expect(distance).toBeGreaterThanOrEqual(4 + 0.5 * 12 - 0.01)
    }
  })

  it('starts Push right ahead of the board, however far away the aim is', () => {
    const { rider, caster, added } = setup(20, 0)
    caster.fire('push', 1, rider, aimAt(rider, 20))
    expect(added[0].z - rider.position.z).toBeLessThan(4.5)
  })

  it.each([120, 130, 138, 144])('sends Push through the wall when cast from z = %i', (z) => {
    const { rider, caster, added } = setup(z)
    caster.fire('push', 0.4, rider, aimAt(rider, 5))
    expect(added[0].z).toBeLessThan(148)
    expect(added[0].z + added[0].length).toBeGreaterThan(163)
  })

  it('sends a strong character\'s Push further and wider, from the same spot', () => {
    const { rider, caster, added } = setup(20, 8)
    caster.fire('push', 1, rider, aimAt(rider, 5))
    caster.muscle = 1.4
    caster.fire('push', 1, rider, aimAt(rider, 5))
    const [usual, strong] = added
    expect(strong.length).toBeCloseTo(usual.length * 1.4)
    expect(strong.width).toBeCloseTo(usual.width * 1.4)
    expect(strong.z).toBeCloseTo(usual.z)
  })

  it('leaves a strong character\'s ramps as they are', () => {
    const { rider, caster, added } = setup(20, 8)
    caster.fire('raise', 1, rider, aimAt(rider, 5))
    caster.muscle = 1.4
    caster.fire('raise', 1, rider, aimAt(rider, 5))
    expect(added[1]).toEqual(added[0])
  })

  it.each([118, 128, 134])('tops the wall with the ramp when cast from z = %i', (z) => {
    const { rider, caster, added } = setup(z)
    caster.fire('raise', 1, rider, aimAt(rider, 5))
    const lip = added[0].z + added[0].length
    expect(lip).toBeGreaterThan(COURSE.walls[0][0] + 0.5)
    expect(lip).toBeLessThan(COURSE.walls[0][0] + 5)
  })

  it.each([285, 300, 306])('ends the ramp at the edge of the chasm when cast from z = %i', (z) => {
    const { rider, caster, added } = setup(z)
    caster.fire('raise', 1, rider, aimAt(rider, 5))
    const lip = added[0].z + added[0].length
    expect(lip).toBeGreaterThan(COURSE.chasms[0][0] - 3)
    expect(lip).toBeLessThanOrEqual(COURSE.chasms[0][0])
  })
})

describe('a ramp that follows the hand', () => {
  it('swells to full size with its lip where it was', () => {
    const { rider, caster, shapes } = setup(20, 8)
    const live = caster.fire('raise', 0.6, rider, aimAt(rider, 12))
    const lip = live.z + live.length
    caster.swell(0.8, rider)
    expect(live.height).toBeCloseTo(4.8)
    caster.swell(1, rider)
    expect(live.height).toBeCloseTo(6)
    expect(live.z + live.length).toBeCloseTo(lip)
    expect(shapes.busy).toBe(true)
    expect(caster.casts).toBe(1)
  })

  it('never heaves up snow under the rider, or shrinks', () => {
    const { rider, caster } = setup(20, 8)
    const live = caster.fire('raise', 0.6, rider, aimAt(rider, 5))
    rider.position.z = live.z - 2
    caster.swell(1, rider)
    expect(live.z).toBeGreaterThan(rider.position.z + 0.9)
    const { height } = live
    rider.position.z = live.z + 3
    caster.swell(1, rider)
    caster.swell(0.6, rider)
    expect(live.height).toBe(height)
  })
})

describe('painting', () => {
  function paint(power: PowerId, z: number, speed: number, seconds: number, dt = 1 / 72) {
    const world = setup(z, speed)
    for (let t = 0; t < seconds; t += dt) {
      world.rider.position.z += speed * dt
      world.caster.paint(power, world.rider, aimAt(world.rider, 10))
    }
    return world
  }

  it.each([1 / 72, 0.05])('leaves no gaps at speed (dt %f)', (dt) => {
    const { added } = paint('freeze', 0, 16, 2, dt)
    for (let i = 1; i < added.length; i += 1) {
      expect(added[i].z - (added[i - 1].z + added[i - 1].length)).toBeLessThanOrEqual(0.01)
    }
    expect(added.length).toBeGreaterThan(6)
  })

  it('starts at the board, so a bogged rider gets moving at once', () => {
    const { added, rider } = paint('freeze', 80, 0, 0.1)
    expect(Math.min(...added.map((s) => s.z))).toBeLessThan(rider.position.z + 2.5)
    expect(Math.max(...added.map((s) => s.z + s.length))).toBeGreaterThan(rider.position.z + 8)
  })

  it('starts a channel ahead of the board instead of digging it into a hole', () => {
    const { added, rider } = paint('carve', 20, 0, 0.1)
    expect(Math.min(...added.map((s) => s.z))).toBeGreaterThan(rider.position.z + 2.5)
  })

  it('does not keep adding snow while nothing moves', () => {
    expect(paint('carve', 20, 0, 3).added.length).toBeLessThan(6)
  })

  it('begins a new stroke after letting go', () => {
    const world = paint('freeze', 0, 0, 0.2)
    const count = world.added.length
    world.caster.release()
    // Further down the mountain, still standing on the snow.
    world.rider.position.set(0, world.surface.getSnowHeight(0, 50), 50)
    world.caster.paint('freeze', world.rider, aimAt(world.rider, 10))
    expect(world.added[count].z).toBeGreaterThan(48)
  })
})

describe('bridging', () => {
  it('spans the chasm level with both edges', () => {
    const { rider, caster, ribbon, surface } = setup(300, 8)
    for (let z = 300; z < 345; z += 0.2) {
      rider.position.z = z
      rider.position.y = surface.getHeight(0, z, rider.position.y)
      caster.paint('freeze', rider, aimAt(rider, 12))
    }
    const edge = surface.getHeight(0, 318, Infinity)
    for (let z = COURSE.chasms[0][0] + 0.5; z < COURSE.chasms[0][1]; z += 0.5) {
      const top = ribbon.heightAt(0, z, edge)
      expect(top, `z = ${z}`).not.toBeNull()
      expect(Math.abs(top! - edge)).toBeLessThan(0.6)
    }
  })

  it('catches a rider already in the air', () => {
    const { rider, caster, ribbon } = setup(318, 14)
    rider.grounded = false
    rider.position.set(0, rider.position.y + 3, 326)
    rider.velocity.set(0, -2, 14)
    caster.paint('freeze', rider, aimAt(rider, 12))
    const below = ribbon.heightAt(0, 330, rider.position.y)
    expect(below).not.toBeNull()
    expect(below!).toBeLessThan(rider.position.y)
  })
})
