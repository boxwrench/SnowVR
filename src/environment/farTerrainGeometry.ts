import * as THREE from 'three'
import { COURSE, courseHeight, courseIce } from '../course/courseProfile'
import { TERRAIN_HALF_SIZE } from '../snow/terrainMath'

export const FAR_TERRAIN_HALF_WIDTH = 480
/** Same as the window's step, so its edges always land on these vertices. */
const NEAR_SPACING = 1.875
const OUTER_LINES = 14
const BEYOND_ENDS = 460

/** Grid lines: evenly spaced from `from` to `to`, then widening outward. */
function gridLines(from: number, to: number, reach: number): number[] {
  const lines: number[] = []
  for (let line = OUTER_LINES; line > 0; line -= 1) {
    lines.push(from - reach * Math.pow(line / OUTER_LINES, 2.2))
  }
  const count = Math.round((to - from) / NEAR_SPACING)
  for (let i = 0; i <= count; i += 1) lines.push(from + i * NEAR_SPACING)
  for (let line = 1; line <= OUTER_LINES; line += 1) {
    lines.push(to + reach * Math.pow(line / OUTER_LINES, 2.2))
  }
  return lines
}

/** The whole mountain at low detail. The snow window is drawn in place of part of it. */
export function createFarTerrainGeometry(): THREE.BufferGeometry {
  const xs = gridLines(
    -TERRAIN_HALF_SIZE,
    TERRAIN_HALF_SIZE,
    FAR_TERRAIN_HALF_WIDTH - TERRAIN_HALF_SIZE,
  )
  const zs = gridLines(COURSE.startZ, COURSE.endZ, BEYOND_ENDS)
  const positions = new Float32Array(xs.length * zs.length * 3)
  const ice = new Float32Array(xs.length * zs.length)
  let at = 0
  for (const z of zs) {
    for (const x of xs) {
      positions[at] = x
      positions[at + 1] = courseHeight(x, z)
      positions[at + 2] = z
      ice[at / 3] = courseIce(x, z)
      at += 3
    }
  }
  const indices: number[] = []
  for (let row = 0; row < zs.length - 1; row += 1) {
    for (let column = 0; column < xs.length - 1; column += 1) {
      const a = row * xs.length + column
      const b = a + xs.length
      indices.push(a, b, b + 1, a, b + 1, a + 1)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setAttribute('aIce', new THREE.BufferAttribute(ice, 1))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}
