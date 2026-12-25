import { describe, expect, it } from 'vitest'
import { IceRibbon, RIBBON_LIFE } from './IceRibbon'
import { createRider, stepRider } from './riderMotion'
import { RideSurface } from './RideSurface'
import { RideableDeformationField } from '../snow/RideableDeformationField'

function bridge(): { ribbon: IceRibbon; surface: RideSurface; edge: number } {
  const ribbon = new IceRibbon()
  const surface = new RideSurface(new RideableDeformationField(), ribbon)
  const edge = surface.getHeight(0, 318, Infinity)
  for (let z = 318; z <= 344; z += 2) ribbon.extend(0, edge, z, 0)
  return { ribbon, surface, edge }
}

describe('ice ribbon', () => {
  it.each([1 / 72, 0.05])('carries a rider across the whole chasm (dt %f)', (dt) => {
    const { ribbon, surface, edge } = bridge()
    const rider = createRider()
    rider.position.set(0, surface.getHeight(0, 308, Infinity), 308)
    let lowest = Infinity
    for (let t = 0; t < 6 && rider.position.z < 348; t += dt) {
      ribbon.step(dt)
      stepRider(rider, { turn: 0, forward: 1, boost: false }, surface, dt)
      if (rider.position.z > 320 && rider.position.z < 342) lowest = Math.min(lowest, rider.position.y)
    }
    expect(rider.position.z).toBeGreaterThanOrEqual(348)
    expect(lowest).toBeGreaterThan(edge - 0.5)
  })

  it('catches a fast fall on a slow frame', () => {
    const { surface, edge } = bridge()
    const rider = createRider()
    rider.grounded = false
    rider.position.set(0, edge + 6, 326)
    rider.velocity.set(0, -15, 8)
    for (let t = 0; t < 1; t += 0.05) stepRider(rider, { turn: 0, forward: 0, boost: false }, surface, 0.05)
    expect(rider.position.y).toBeGreaterThan(edge - 0.2)
  })

  it('is not a ceiling or a step for someone well below it', () => {
    const { ribbon, edge } = bridge()
    expect(ribbon.heightAt(0, 330, edge - 1.5)).toBeNull()
    expect(ribbon.heightAt(0, 330, edge + 5)).toBeCloseTo(edge)
    expect(ribbon.heightAt(4, 330, edge)).toBeNull()
  })

  it('melts away, oldest first, and clears at once on restart', () => {
    const ribbon = new IceRibbon()
    ribbon.extend(0, 0, 0, 0)
    ribbon.step(RIBBON_LIFE / 2)
    ribbon.extend(0, 0, 10, 0)
    ribbon.step(RIBBON_LIFE / 2 + 0.1)
    expect(ribbon.heightAt(0, 0, 0)).toBeNull()
    expect(ribbon.heightAt(0, 10, 0)).toBe(0)
    ribbon.clear()
    expect(ribbon.heightAt(0, 10, 0)).toBeNull()
  })

  it('reuses the oldest piece when the pool is full', () => {
    const ribbon = new IceRibbon(4)
    for (let i = 0; i < 6; i += 1) ribbon.extend(0, 0, i * 10, 0)
    expect(ribbon.heightAt(0, 0, 0)).toBeNull()
    expect(ribbon.heightAt(0, 50, 0)).toBe(0)
  })
})
