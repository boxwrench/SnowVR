import { describe, expect, it } from 'vitest'
import {
  COURSE,
  courseDrift,
  courseHeight,
  coursePowder,
  gullyCentre,
} from './courseProfile'

const CELL = 0.46875
const degrees = (angle: number) => Math.tan((angle * Math.PI) / 180)

/** Steepest climb met riding straight downhill at `x`. */
function steepestRise(x: number, fromZ: number, toZ: number): number {
  let steepest = -Infinity
  for (let z = fromZ; z < toZ; z += CELL) {
    steepest = Math.max(steepest, (courseHeight(x, z + CELL) - courseHeight(x, z)) / CELL)
  }
  return steepest
}

function steepestRiseOnLine(skip: ReadonlyArray<readonly [number, number]>): number {
  let steepest = -Infinity
  for (let z = -30; z < COURSE.finishZ; z += CELL) {
    if (skip.some(([from, to]) => z > from - 4 && z < to + 4)) continue
    const rise = courseHeight(gullyCentre(z + CELL), z + CELL) - courseHeight(gullyCentre(z), z)
    steepest = Math.max(steepest, rise / CELL)
  }
  return steepest
}

function countTurns(minimumSwing: number): number {
  let turns = 0
  let extreme = 0
  let direction = 0
  for (let z = COURSE.gullies[0][0]; z <= COURSE.gullies[0][1]; z += CELL) {
    const x = gullyCentre(z)
    if (direction === 0 && Math.abs(x) > 1) direction = Math.sign(x)
    if ((x - extreme) * direction > 0) extreme = x
    else if (Math.abs(x - extreme) > minimumSwing) {
      turns += 1
      direction = -direction
      extreme = x
    }
  }
  return turns
}

describe('course profile', () => {
  it('falls overall from start to finish', () => {
    expect(courseHeight(0, 0) - courseHeight(0, COURSE.finishZ)).toBeGreaterThan(45)
  })

  it('blocks the canyon mouth with 5 m of removable snow', () => {
    for (let x = -14; x <= 14; x += 2) expect(courseDrift(x, 154)).toBeCloseTo(5, 0)
    expect(courseDrift(0, 140)).toBe(0)
    expect(courseDrift(0, 170)).toBe(0)
  })

  it('makes the snow wall too steep to climb', () => {
    expect(steepestRise(0, 146, 154)).toBeGreaterThan(degrees(50))
  })

  it('leaves no way around the wall inside the rideable width', () => {
    for (let x = -56; x <= 56; x += 1) {
      expect(steepestRise(x, 136, 156), `x = ${x}`).toBeGreaterThan(degrees(48))
    }
  })

  it('keeps the far lip level with the near lip across a deep gap', () => {
    expect(Math.abs(courseHeight(0, 344) - courseHeight(0, 318))).toBeLessThan(0.3)
    expect(courseHeight(0, 331)).toBeLessThan(courseHeight(0, 318) - 12)
  })

  it('cuts the chasm across the whole rideable width', () => {
    for (let x = -56; x <= 56; x += 4) {
      expect(courseHeight(x, 331), `x = ${x}`).toBeLessThan(courseHeight(0, 318) - 8)
    }
  })

  it('bends the gully three times by at least 9 m', () => {
    expect(countTurns(9)).toBe(3)
  })

  it('walls the gully in on both sides', () => {
    for (let z = 185; z <= 285; z += 5) {
      const centre = gullyCentre(z)
      for (const side of [-1, 1]) {
        const rise = courseHeight(centre + side * 17, z) - courseHeight(centre, z)
        expect(rise, `z = ${z}, side ${side}`).toBeGreaterThan(9)
      }
    }
  })

  it('has no accidental blockers on the riding line', () => {
    expect(steepestRiseOnLine([COURSE.walls[0], COURSE.chasms[0]])).toBeLessThan(degrees(25))
  })

  it('fills only the meadow with deep powder, right across', () => {
    for (const x of [-50, 0, 50]) expect(coursePowder(x, 98)).toBe(1)
    expect(coursePowder(0, 60)).toBe(0)
    expect(coursePowder(0, 135)).toBe(0)
  })
})
