/** Lumps of snow in the crescent that follows the rider. */
export const TUMBLES = 150
/** The middle of the wave never comes closer than this, or it would swallow the camera. */
const NEAREST = 15

export interface Tumble {
  x: number
  z: number
  /** Metres above the ground. */
  lift: number
  size: number
}

function ease(value: number): number {
  const t = Math.max(0, Math.min(1, value))
  return t * t * (3 - 2 * t)
}

/** How far past the rider the tips of the wave reach, in metres. */
export function armReach(danger: number): number {
  return -16 + 44 * ease(danger * 1.3)
}

/** A cheap repeatable number from 0 to 1 for each lump. */
function chance(i: number, salt: number): number {
  const value = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453
  return value - Math.floor(value)
}

/**
 * Where one lump of the wave is: a crescent behind the rider whose arms reach
 * forward on both sides as it nears. The lumps roll over the crest and round again.
 */
export function placeTumble(i: number, rider: { readonly x: number; readonly z: number }, gap: number, danger: number, time: number, out: Tumble): Tumble {
  const side = i % 2 === 0 ? -1 : 1
  // More of them toward the tips, which are what is seen.
  const along = Math.pow(((i >> 1) + chance(i, 1)) / (TUMBLES / 2), 0.8)
  const back = rider.z - Math.max(NEAREST, gap + 3)
  const tip = rider.z + armReach(danger)
  const roll = time * (2.2 + chance(i, 2) * 1.6) + chance(i, 3) * Math.PI * 2
  const crest = 1 - along * 0.4
  const bulk = 1.1 + chance(i, 4) * 1.3
  out.size = bulk * (1 - along * 0.4)
  const turn = (1.1 + chance(i, 5) * 1.4) * crest
  out.lift = out.size * 0.35 + (1 + Math.sin(roll)) * turn * (0.6 + crest) + (1 - along) * 2.6
  out.z = back + (tip - back) * along * along + Math.cos(roll) * turn * 0.7
  const width = 20 - 7 * ease(danger * 1.2)
  const across = width * Math.pow(Math.sin(Math.min(1, along * 1.25) * Math.PI * 0.5), 0.75) + chance(i, 6) * 3.4 * along
  // Beside the rider and the camera there is always a clear lane.
  const lane = out.z > rider.z - NEAREST ? 5.5 + out.size * 1.4 : 0
  out.x = rider.x + side * Math.max(across, lane)
  return out
}
