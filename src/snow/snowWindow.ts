import { COURSE_CELL } from '../course/courseMap'
import { COURSE } from '../course/courseProfile'
import { TERRAIN_HALF_SIZE } from './terrainMath'

/** Metres the window moves at a time: 4 mesh cells, 16 snow texels. */
export const WINDOW_STEP = COURSE_CELL * 4
/** Metres the window's centre sits ahead of the rider. */
const WINDOW_LEAD = 25
/** Fraction of a step the rider must overshoot before the window moves. */
const HYSTERESIS = 0.75

/**
 * Centre of the detailed snow for a rider at `riderZ`. The window only slides
 * along the run, never sideways, and stays put until the rider clearly moves on.
 */
export function windowCentreFor(riderZ: number, current: number): number {
  const first = COURSE.startZ + TERRAIN_HALF_SIZE
  const last = COURSE.endZ - TERRAIN_HALF_SIZE
  const wanted = Math.max(first, Math.min(last, riderZ + WINDOW_LEAD))
  if (Math.abs(wanted - current) < WINDOW_STEP * HYSTERESIS) return current
  return Math.round(wanted / WINDOW_STEP) * WINDOW_STEP
}

/** Row of the course map at the window's downhill edge. */
export function windowRow(centreZ: number): number {
  return (COURSE.endZ - centreZ - TERRAIN_HALF_SIZE) / COURSE_CELL
}
