import * as THREE from 'three'
import {
  evaluateTerrainProfile,
  getTerrainHeight,
  TERRAIN_HALF_SIZE,
} from '../snow/terrainMath'

export const FAR_TERRAIN_HALF_SIZE = 480

/** Every second patch-edge vertex, so the two meshes share edge positions. */
const VERTICES_PER_SIDE = 128
const RING_VERTICES = VERTICES_PER_SIDE * 4
const RING_COUNT = 20
/** A lowered ring tucked under the patch hides hairline cracks at the seam. */
const SKIRT_INSET = 1
const SKIRT_DROP = 0.3

/** Point `index` of a square ring, counter-clockwise seen from above. */
function ringPoint(index: number, halfSize: number): [number, number] {
  const side = Math.floor(index / VERTICES_PER_SIDE)
  const along = -halfSize + ((index % VERTICES_PER_SIDE) / VERTICES_PER_SIDE) * 2 * halfSize
  if (side === 0) return [along, halfSize]
  if (side === 1) return [halfSize, -along]
  if (side === 2) return [-along, -halfSize]
  return [-halfSize, along]
}

/**
 * Ground beyond the detailed patch: square rings that start on the patch edge
 * and widen with distance, so detail is spent where it can be seen.
 */
export function createFarTerrainGeometry(): THREE.BufferGeometry {
  const growth = Math.pow(FAR_TERRAIN_HALF_SIZE / TERRAIN_HALF_SIZE, 1 / (RING_COUNT - 1))
  const halfSizes = [TERRAIN_HALF_SIZE - SKIRT_INSET]
  for (let ring = 0; ring < RING_COUNT; ring += 1) {
    halfSizes.push(TERRAIN_HALF_SIZE * Math.pow(growth, ring))
  }

  const positions = new Float32Array(halfSizes.length * RING_VERTICES * 3)
  halfSizes.forEach((halfSize, ring) => {
    for (let index = 0; index < RING_VERTICES; index += 1) {
      const [x, z] = ringPoint(index, halfSize)
      const y = ring <= 1 ? getTerrainHeight(x, z) : evaluateTerrainProfile(x, z)
      const offset = (ring * RING_VERTICES + index) * 3
      positions[offset] = x
      positions[offset + 1] = ring === 0 ? y - SKIRT_DROP : y
      positions[offset + 2] = z
    }
  })

  const indices: number[] = []
  for (let ring = 0; ring < halfSizes.length - 1; ring += 1) {
    for (let index = 0; index < RING_VERTICES; index += 1) {
      const next = (index + 1) % RING_VERTICES
      const inner = ring * RING_VERTICES
      const outer = inner + RING_VERTICES
      indices.push(inner + index, outer + index, outer + next)
      indices.push(inner + index, outer + next, inner + next)
    }
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}
