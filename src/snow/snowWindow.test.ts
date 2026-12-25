import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { COURSE } from '../course/courseProfile'
import { RideableDeformationField } from './RideableDeformationField'
import { TERRAIN_HALF_SIZE } from './terrainMath'
import { WINDOW_STEP, windowCentreFor, windowRow } from './snowWindow'

function raiseAt(field: RideableDeformationField, x: number, z: number): void {
  field.update(1 / 72, {
    pos: new THREE.Vector3(x, z, 2),
    depth: -1,
    berm: 0,
    ice: 1,
    wetness: 0,
    affectsRide: true,
    maxDepression: 1,
    maxBerm: 1,
  }, 0)
}

describe('snow window', () => {
  it('leads the rider downhill in whole steps', () => {
    const centre = windowCentreFor(200, 0)
    expect(centre % WINDOW_STEP).toBeCloseTo(0, 6)
    expect(centre - 200).toBeGreaterThan(20)
    expect(centre - 200).toBeLessThan(30)
  })

  it('never leaves the authored run', () => {
    expect(windowCentreFor(-500, 0) - TERRAIN_HALF_SIZE).toBeGreaterThanOrEqual(COURSE.startZ)
    expect(windowCentreFor(5000, 0) + TERRAIN_HALF_SIZE).toBeLessThanOrEqual(COURSE.endZ)
  })

  it('always starts on a whole row of the course map', () => {
    for (let z = 0; z < 460; z += 7.3) {
      const row = windowRow(windowCentreFor(z, 0))
      expect(row).toBeCloseTo(Math.round(row), 6)
    }
  })

  it('does not flicker while the rider jitters on a boundary', () => {
    let centre = windowCentreFor(100, 0)
    let steps = 0
    for (let i = 0; i < 400; i += 1) {
      const next = windowCentreFor(100 + (i / 400) * WINDOW_STEP + (i % 2 ? 0.1 : -0.1), centre)
      if (next !== centre) steps += 1
      centre = next
    }
    expect(steps).toBeLessThanOrEqual(1)
  })
})

describe('scrolling the ridden snow', () => {
  it('keeps a shape at the same place in the world', () => {
    const field = new RideableDeformationField()
    raiseAt(field, 3, 30)
    const height = field.getHeightOffset(3, 30)
    const ice = field.getIce(3, 30)
    expect(height).toBeGreaterThan(0.5)
    field.scrollTo(10 * WINDOW_STEP)
    expect(field.getHeightOffset(3, 30)).toBeCloseTo(height, 5)
    expect(field.getIce(3, 30)).toBeCloseTo(ice, 5)
    field.scrollTo(4 * WINDOW_STEP)
    expect(field.getHeightOffset(3, 30)).toBeCloseTo(height, 5)
  })

  it('enters clean snow and forgets what it left behind', () => {
    const field = new RideableDeformationField()
    raiseAt(field, 0, -40)
    field.scrollTo(32 * WINDOW_STEP)
    field.scrollTo(0)
    expect(field.getHeightOffset(0, -40)).toBe(0)
    raiseAt(field, 0, 0)
    field.scrollTo(200 * WINDOW_STEP)
    let sum = 0
    for (const value of field.berm) sum += value
    expect(sum).toBe(0)
  })

  it('reports untouched snow outside the window', () => {
    const field = new RideableDeformationField()
    raiseAt(field, 0, 59.5)
    expect(field.getHeightOffset(0, 90)).toBe(0)
  })
})
