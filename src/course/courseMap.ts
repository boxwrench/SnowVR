import { SCENERY, solidHeight, solidsOf } from '../scenery/sceneryLayout'
import { COURSE, courseDrift, courseHeight, coursePowder } from './courseProfile'

/** Metres between grid points, the same spacing as the terrain mesh. */
export const COURSE_CELL = 0.46875
export const COURSE_WIDTH = 120
export const COURSE_COLUMNS = COURSE_WIDTH / COURSE_CELL + 1
export const COURSE_ROWS = (COURSE.endZ - COURSE.startZ) / COURSE_CELL + 1

/**
 * RGBA per grid point: height, removable drift, height of props that cast
 * shadows, and powder depth. Row 0 is the bottom of the run and z falls as rows
 * rise, matching the orientation of a plane rotated to lie flat.
 */
export function createCourseMap(): Float32Array<ArrayBuffer> {
  const map = new Float32Array(COURSE_ROWS * COURSE_COLUMNS * 4)
  let at = 0
  for (let row = 0; row < COURSE_ROWS; row += 1) {
    const z = COURSE.endZ - row * COURSE_CELL
    for (let column = 0; column < COURSE_COLUMNS; column += 1) {
      const x = column * COURSE_CELL - COURSE_WIDTH / 2
      map[at] = courseHeight(x, z)
      map[at + 1] = courseDrift(x, z)
      map[at + 3] = coursePowder(x, z)
      at += 4
    }
  }
  for (const item of SCENERY) {
    for (const solid of solidsOf(item)) {
      // Thinner than a cell: nothing to ride into and too slight to shade.
      if (solid.radius < COURSE_CELL) continue
      const firstRow = Math.ceil((COURSE.endZ - solid.z - solid.radius) / COURSE_CELL)
      const lastRow = Math.floor((COURSE.endZ - solid.z + solid.radius) / COURSE_CELL)
      const firstColumn = Math.ceil((solid.x - solid.radius + COURSE_WIDTH / 2) / COURSE_CELL)
      const lastColumn = Math.floor((solid.x + solid.radius + COURSE_WIDTH / 2) / COURSE_CELL)
      for (let row = Math.max(0, firstRow); row <= Math.min(COURSE_ROWS - 1, lastRow); row += 1) {
        for (let column = Math.max(0, firstColumn); column <= Math.min(COURSE_COLUMNS - 1, lastColumn); column += 1) {
          const x = column * COURSE_CELL - COURSE_WIDTH / 2
          const z = COURSE.endZ - row * COURSE_CELL
          const cell = (row * COURSE_COLUMNS + column) * 4 + 2
          map[cell] = Math.max(map[cell], solidHeight(solid, Math.hypot(x - solid.x, z - solid.z)))
        }
      }
    }
  }
  return map
}

export const COURSE_MAP = createCourseMap()

/** RG per grid point: height(x-1) - height(x+1), and height(z-1) - height(z+1). */
function createCourseGradient(): Float32Array<ArrayBuffer> {
  const gradient = new Float32Array(COURSE_ROWS * COURSE_COLUMNS * 2)
  const height = (row: number, column: number) => COURSE_MAP[(row * COURSE_COLUMNS + column) * 4]
  for (let row = 0; row < COURSE_ROWS; row += 1) {
    const downhill = Math.max(0, row - 1)
    const uphill = Math.min(COURSE_ROWS - 1, row + 1)
    for (let column = 0; column < COURSE_COLUMNS; column += 1) {
      const at = (row * COURSE_COLUMNS + column) * 2
      gradient[at] = height(row, Math.max(0, column - 1))
        - height(row, Math.min(COURSE_COLUMNS - 1, column + 1))
      gradient[at + 1] = height(uphill, column) - height(downhill, column)
    }
  }
  return gradient
}

export const COURSE_GRADIENT = createCourseGradient()

/** Bilinear sample of one map channel, clamped to the edges of the run. */
export function sampleCourse(channel: 1 | 2 | 3, x: number, z: number): number {
  const gridX = Math.max(0, Math.min(COURSE_COLUMNS - 1, (x + COURSE_WIDTH / 2) / COURSE_CELL))
  const gridRow = Math.max(0, Math.min(COURSE_ROWS - 1, (COURSE.endZ - z) / COURSE_CELL))
  const column = Math.min(COURSE_COLUMNS - 2, Math.floor(gridX))
  const row = Math.min(COURSE_ROWS - 2, Math.floor(gridRow))
  const fx = gridX - column
  const fr = gridRow - row
  const at = (row * COURSE_COLUMNS + column) * 4 + channel
  const below = at + COURSE_COLUMNS * 4
  const top = COURSE_MAP[at] + (COURSE_MAP[at + 4] - COURSE_MAP[at]) * fx
  const bottom = COURSE_MAP[below] + (COURSE_MAP[below + 4] - COURSE_MAP[below]) * fx
  return top + (bottom - top) * fr
}

/** Height on the drawn surface: split along the same diagonal as the mesh triangles. */
export function getCourseHeight(x: number, z: number): number {
  const gridX = Math.max(0, Math.min(COURSE_COLUMNS - 1, (x + COURSE_WIDTH / 2) / COURSE_CELL))
  const gridRow = Math.max(0, Math.min(COURSE_ROWS - 1, (COURSE.endZ - z) / COURSE_CELL))
  const column = Math.min(COURSE_COLUMNS - 2, Math.floor(gridX))
  const row = Math.min(COURSE_ROWS - 2, Math.floor(gridRow))
  const fx = gridX - column
  const fr = gridRow - row
  const at = (row * COURSE_COLUMNS + column) * 4
  const below = at + COURSE_COLUMNS * 4
  if (fr >= fx) {
    return COURSE_MAP[at] * (1 - fr) + COURSE_MAP[below] * (fr - fx) + COURSE_MAP[below + 4] * fx
  }
  return COURSE_MAP[at] * (1 - fx) + COURSE_MAP[at + 4] * (fx - fr) + COURSE_MAP[below + 4] * fr
}
