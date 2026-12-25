import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { TERRAIN_HALF_SIZE } from '../snow/terrainMath'
import { FAR_TERRAIN_HALF_SIZE } from './farTerrainGeometry'
import {
  FOG_FAR,
  FOG_NEAR,
  NEAR_PEAK_RADIUS,
  SUN_POSITION,
  getSunDirection,
} from './atmosphereConfig'

describe('shared atmosphere framing', () => {
  it('keeps the sun low, ahead of downhill, and off to one side', () => {
    const sun = getSunDirection(new THREE.Vector3())
    const elevation = THREE.MathUtils.radToDeg(Math.asin(sun.y))
    expect(elevation).toBeGreaterThanOrEqual(15)
    expect(elevation).toBeLessThanOrEqual(20)
    expect(sun.z).toBeGreaterThan(Math.abs(sun.x))
    expect(Math.abs(sun.x)).toBeGreaterThan(0.2)
  })

  it('keeps the rideable patch clear and finishes fogging near the peaks', () => {
    expect(FOG_NEAR).toBeGreaterThanOrEqual(TERRAIN_HALF_SIZE)
    expect(FOG_FAR).toBeGreaterThan(FAR_TERRAIN_HALF_SIZE)
    expect(FOG_FAR).toBeLessThan(NEAR_PEAK_RADIUS + 200)
  })

  it('derives a unit sun direction from the sun position', () => {
    const direction = getSunDirection(new THREE.Vector3())
    expect(direction.length()).toBeCloseTo(1)

    const expected = new THREE.Vector3(...SUN_POSITION).normalize()
    expect(direction.x).toBeCloseTo(expected.x)
    expect(direction.y).toBeCloseTo(expected.y)
    expect(direction.z).toBeCloseTo(expected.z)
  })

  it('writes into the supplied target rather than allocating', () => {
    const target = new THREE.Vector3()
    expect(getSunDirection(target)).toBe(target)
  })
})
