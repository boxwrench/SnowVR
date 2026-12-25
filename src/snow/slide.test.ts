import { beforeEach, describe, expect, it } from 'vitest'
import { LOOSE_SNOW_SLOPE, MAX_SLIDE_RATE, slideStep, type SlideField } from './slide'

const SIZE = 65
const CELL = 0.47
const METRES_PER_UNIT = 1.8

/** A 1.8 m block with vertical sides in the middle of a flat field. */
function blockField(): SlideField {
  const make = () => new Float32Array(SIZE * SIZE)
  const field = { depression: make(), berm: make(), ice: make(), wetness: make(), scratch: make(), resolution: SIZE }
  for (let row = 28; row <= 36; row += 1) {
    for (let column = 28; column <= 36; column += 1) field.berm[row * SIZE + column] = 1
  }
  return field
}

const total = (values: Float32Array) => values.reduce((sum, value) => sum + value, 0)

describe('sliding snow', () => {
  let field: SlideField
  beforeEach(() => { field = blockField() })

  it('neither creates nor destroys snow', () => {
    const before = total(field.berm)
    for (let step = 0; step < 200; step += 1) slideStep(field, CELL, MAX_SLIDE_RATE)
    expect(Math.abs(total(field.berm) - before)).toBeLessThan(before * 0.001)
  })

  it('settles at the angle loose snow can hold', () => {
    for (let step = 0; step < 200; step += 1) slideStep(field, CELL, MAX_SLIDE_RATE)
    let steepest = 0
    for (let row = 0; row < SIZE - 1; row += 1) {
      for (let column = 0; column < SIZE - 1; column += 1) {
        const i = row * SIZE + column
        steepest = Math.max(
          steepest,
          Math.abs(field.berm[i] - field.berm[i + 1]),
          Math.abs(field.berm[i] - field.berm[i + SIZE]),
        )
      }
    }
    // The last trickles are too small for the snow texture, so it rests a little steep.
    expect((steepest * METRES_PER_UNIT) / CELL).toBeLessThanOrEqual(LOOSE_SNOW_SLOPE * 1.1)
    expect(steepest).toBeGreaterThan(0.05)
  })

  it('holds its shape once frozen', () => {
    field.ice.fill(1)
    const before = field.berm.slice()
    for (let step = 0; step < 50; step += 1) slideStep(field, CELL, MAX_SLIDE_RATE)
    expect(field.berm).toEqual(before)
  })

  it('stays stable when frames are long and the requested rate is too high', () => {
    for (let step = 0; step < 100; step += 1) {
      slideStep(field, CELL, 5)
      // One assertion per step, not per cell: 845,000 expect calls time out.
      expect(field.berm.every((value) => value >= 0 && value <= 1)).toBe(true)
    }
  })

  it('gives the same result when limited to the rows that hold snow', () => {
    const limited = blockField()
    for (let step = 0; step < 6; step += 1) {
      slideStep(field, CELL, MAX_SLIDE_RATE)
      slideStep(limited, CELL, MAX_SLIDE_RATE, 28 - step, 36 + step)
    }
    expect(limited.berm).toEqual(field.berm)
  })

  it('leaves rows outside the given range alone', () => {
    const before = field.berm.slice()
    slideStep(field, CELL, MAX_SLIDE_RATE, 2, 5)
    expect(field.berm).toEqual(before)
  })
})
