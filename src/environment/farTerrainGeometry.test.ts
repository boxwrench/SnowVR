import { describe, expect, it } from 'vitest'
import { getTerrainHeight, TERRAIN_HALF_SIZE } from '../snow/terrainMath'
import { createFarTerrainGeometry, FAR_TERRAIN_HALF_SIZE } from './farTerrainGeometry'

function vertices(): { x: number; y: number; z: number; halfSize: number }[] {
  const array = createFarTerrainGeometry().attributes.position.array
  const result = []
  for (let i = 0; i < array.length; i += 3) {
    const [x, y, z] = [array[i], array[i + 1], array[i + 2]]
    result.push({ x, y, z, halfSize: Math.max(Math.abs(x), Math.abs(z)) })
  }
  return result
}

describe('far terrain', () => {
  it('surrounds the detailed patch without covering it', () => {
    const halfSizes = vertices().map((v) => v.halfSize)
    expect(Math.min(...halfSizes)).toBeGreaterThanOrEqual(TERRAIN_HALF_SIZE - 1.001)
    expect(Math.max(...halfSizes)).toBeCloseTo(FAR_TERRAIN_HALF_SIZE)
    expect(FAR_TERRAIN_HALF_SIZE).toBe(480)
  })

  it('stays within its vertex budget', () => {
    expect(vertices().length).toBeLessThanOrEqual(11000)
  })

  it('meets the detailed patch at its edge', () => {
    const edge = vertices().filter((v) => Math.abs(v.halfSize - TERRAIN_HALF_SIZE) < 0.001)
    expect(edge.length).toBeGreaterThanOrEqual(512)
    for (const v of edge) {
      expect(Math.abs(v.y - getTerrainHeight(v.x, v.z))).toBeLessThan(0.05)
    }
  })

  it('faces upward', () => {
    const normals = createFarTerrainGeometry().attributes.normal.array
    for (let i = 1; i < normals.length; i += 3) expect(normals[i]).toBeGreaterThan(0)
  })
})
