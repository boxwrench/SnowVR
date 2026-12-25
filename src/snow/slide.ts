/** Loose snow slides until no face is steeper than 38 degrees. */
export const LOOSE_SNOW_SLOPE = Math.tan((38 * Math.PI) / 180)
/** Above this, exchange between four neighbours could overshoot and ring. */
export const MAX_SLIDE_RATE = 0.2
/** Trickles below this are lost to rounding in the 16-bit snow texture. */
export const MIN_SLIDE_FLOW = 0.004
/** Metres of height in one unit of dry raised snow. */
export const METRES_PER_BERM_UNIT = 1.8
/** Metres of depth in one unit of depression. */
export const METRES_PER_DEPRESSION_UNIT = 1.2
/** The most either store will hold: about 6 m up or down. */
export const MAX_RAISED_UNITS = 3.4
export const MAX_DUG_UNITS = 5
/** Wind fills in trails up to this deep; deeper cuts were made to last. */
export const REFILL_FADE_FROM = 0.2
export const REFILL_FADE_TO = 0.3

const WET_BERM_BONUS_METRES = 1.4

export interface SlideField {
  readonly depression: Float32Array
  readonly berm: Float32Array
  readonly ice: Float32Array
  readonly wetness: Float32Array
  /** Same length as the others; holds the change while the old state is read. */
  readonly scratch: Float32Array
  readonly resolution: number
}

/**
 * Moves loose raised snow downhill between neighbouring cells. Every transfer
 * is computed once from the previous state and applied to both cells, so no
 * snow appears or vanishes. Ice and wet snow hold their shape.
 * The GPU simulation applies the same rule; keep the two in step.
 *
 * `firstRow` and `lastRow` bound the rows holding raised snow; snow may also
 * spill one row past either end.
 */
export function slideStep(
  field: SlideField,
  cellSize: number,
  rate: number,
  firstRow = 0,
  lastRow = field.resolution - 1,
): void {
  const { depression, berm, ice, wetness, scratch, resolution } = field
  const step = Math.min(rate, MAX_SLIDE_RATE)
  const holdable = LOOSE_SNOW_SLOPE * cellSize
  const top = Math.max(0, firstRow - 1)
  const bottom = Math.min(resolution - 1, lastRow + 1)
  scratch.fill(0, top * resolution, (bottom + 1) * resolution)

  const heightAt = (i: number) => -depression[i] * METRES_PER_DEPRESSION_UNIT
    + berm[i] * (METRES_PER_BERM_UNIT + wetness[i] * WET_BERM_BONUS_METRES)

  const exchange = (a: number, b: number) => {
    if (berm[a] === 0 && berm[b] === 0) return
    const drop = heightAt(a) - heightAt(b)
    const excess = Math.abs(drop) - holdable
    if (excess <= 0) return
    const from = drop > 0 ? a : b
    const to = drop > 0 ? b : a
    // Negative ice is packed snow, which holds just as firmly.
    const loose = (1 - Math.abs(ice[from])) * (1 - wetness[from])
    const flow = Math.min(berm[from] * 0.25, (step * excess) / METRES_PER_BERM_UNIT) * loose
    if (flow < MIN_SLIDE_FLOW) return
    scratch[from] -= flow
    scratch[to] += flow
  }

  for (let row = top; row <= bottom; row += 1) {
    for (let column = 0; column < resolution; column += 1) {
      const i = row * resolution + column
      if (column + 1 < resolution) exchange(i, i + 1)
      if (row < bottom) exchange(i, i + resolution)
    }
  }
  for (let i = top * resolution; i < (bottom + 1) * resolution; i += 1) berm[i] += scratch[i]
}
