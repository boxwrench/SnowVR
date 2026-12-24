/**
 * Limits on the board's own trail. Uncapped, holding a line for a second built
 * 1.8 m berms narrower than the 0.47 m terrain mesh can represent, which drew
 * as jagged spikes that hid the rider. Values are in deformation units.
 */
export const CARVE_MAX_DEPRESSION = 0.2
export const CARVE_MAX_BERM = 0.15
/** Metres. Two mesh cells, so the trail is always resolved by the geometry. */
export const CARVE_MIN_RADIUS = 0.9
/** Metres behind the rider, so the trail starts at the tail of the board. */
export const CARVE_TRAIL_OFFSET = 1.1

/** Adds up to `cap`, but never lowers a value already above it. */
export function applyCapped(current: number, amount: number, cap: number): number {
  return Math.max(current, Math.min(current + amount, cap))
}
