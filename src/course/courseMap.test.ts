import { describe, expect, it } from 'vitest'
import {
  COURSE_CELL,
  COURSE_COLUMNS,
  COURSE_GRADIENT,
  COURSE_MAP,
  COURSE_ROWS,
  createCourseMap,
  getCourseHeight,
} from './courseMap'
import { COURSE, courseDrift, courseHeight, coursePowder } from './courseProfile'

const worldX = (column: number) => column * COURSE_CELL - 60
const worldZ = (row: number) => COURSE.endZ - row * COURSE_CELL

describe('course map', () => {
  it('covers the whole run at the terrain mesh spacing', () => {
    expect(worldX(COURSE_COLUMNS - 1)).toBe(60)
    expect(worldZ(COURSE_ROWS - 1)).toBe(COURSE.startZ)
  })

  it('matches the profile at grid points', () => {
    for (let sample = 0; sample < 200; sample += 1) {
      const column = (sample * 97) % COURSE_COLUMNS
      const row = (sample * 389) % COURSE_ROWS
      const at = (row * COURSE_COLUMNS + column) * 4
      const x = worldX(column)
      const z = worldZ(row)
      expect(COURSE_MAP[at]).toBeCloseTo(courseHeight(x, z), 3)
      expect(COURSE_MAP[at + 1]).toBeCloseTo(courseDrift(x, z), 3)
      expect(COURSE_MAP[at + 3]).toBeCloseTo(coursePowder(x, z), 3)
      expect(getCourseHeight(x, z)).toBeCloseTo(COURSE_MAP[at], 3)
    }
  })

  it('stores neighbour differences the way the vertex shader reads them', () => {
    const row = 700
    const column = 90
    const at = row * COURSE_COLUMNS + column
    const height = (r: number, c: number) => COURSE_MAP[(r * COURSE_COLUMNS + c) * 4]
    expect(COURSE_GRADIENT[at * 2]).toBeCloseTo(height(row, column - 1) - height(row, column + 1), 4)
    expect(COURSE_GRADIENT[at * 2 + 1]).toBeCloseTo(height(row + 1, column) - height(row - 1, column), 4)
  })

  it('bakes quickly enough not to delay loading', () => {
    const start = performance.now()
    createCourseMap()
    const elapsed = performance.now() - start
    console.log(`course baked in ${elapsed.toFixed(0)} ms`)
    expect(elapsed).toBeLessThan(500)
  })
})
