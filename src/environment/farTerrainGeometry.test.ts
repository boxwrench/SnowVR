import { describe, expect, it } from 'vitest'
import { COURSE, courseHeight } from '../course/courseProfile'
import { WINDOW_STEP, windowCentreFor } from '../snow/snowWindow'
import { TERRAIN_HALF_SIZE } from '../snow/terrainMath'
import { createFarTerrainGeometry, FAR_TERRAIN_HALF_WIDTH } from './farTerrainGeometry'

const geometry = createFarTerrainGeometry()
const { array } = geometry.attributes.position
const values = (axis: number) => {
  const found = new Set<number>()
  for (let i = axis; i < array.length; i += 3) found.add(array[i])
  return found
}

describe('far terrain', () => {
  it('reaches past the run in every direction', () => {
    const xs = [...values(0)]
    const zs = [...values(2)]
    expect(Math.max(...xs)).toBeCloseTo(FAR_TERRAIN_HALF_WIDTH)
    expect(Math.min(...xs)).toBeCloseTo(-FAR_TERRAIN_HALF_WIDTH)
    expect(Math.min(...zs)).toBeLessThan(COURSE.startZ - 400)
    expect(Math.max(...zs)).toBeGreaterThan(COURSE.endZ + 400)
  })

  it('has a line of vertices under every edge the snow window can have', () => {
    const zs = values(2)
    for (let z = 0; z <= COURSE.finishZ; z += WINDOW_STEP) {
      const centre = windowCentreFor(z, -999)
      expect(zs.has(centre + TERRAIN_HALF_SIZE)).toBe(true)
      expect(zs.has(centre - TERRAIN_HALF_SIZE)).toBe(true)
    }
    expect(values(0).has(TERRAIN_HALF_SIZE)).toBe(true)
  })

  it('follows the course', () => {
    for (let i = 0; i < array.length; i += 3 * 997) {
      expect(array[i + 1]).toBeCloseTo(courseHeight(array[i], array[i + 2]), 3)
    }
  })

  it('faces upward within its vertex budget', () => {
    expect(array.length / 3).toBeLessThanOrEqual(34000)
    const normals = geometry.attributes.normal.array
    let downward = 0
    for (let i = 1; i < normals.length; i += 3) if (normals[i] <= 0) downward += 1
    expect(downward).toBe(0)
  })
})
