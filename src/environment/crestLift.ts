/** Across the run and a little down it, the way the ripples in the snow already lie. */
export const WIND = { x: 0.9578, z: 0.2873 } as const
/** Metres either side of a place that decide whether it is a crest. */
const REACH = 1.4

/** How readily the wind lifts snow here: 0 on flat ground, slopes and hollows, 1 on a sharp ridge. */
export function crestLift(height: (x: number, z: number) => number, x: number, z: number): number {
  const sides = (height(x + WIND.x * REACH, z + WIND.z * REACH) + height(x - WIND.x * REACH, z - WIND.z * REACH)) / 2
  return Math.min(1, Math.max(0, (height(x, z) - sides - 0.05) * 1.6))
}
