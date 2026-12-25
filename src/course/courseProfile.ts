import { gradientNoise3D } from '../snow/terrainMath'

/** Metres along the run (+Z is downhill). Each pair is where a place begins and ends. */
export const COURSE = {
  startZ: -60,
  endZ: 540,
  finishZ: 460,
  powder: [70, 125],
  wall: [150, 158],
  gully: [180, 290],
  chasm: [320, 342],
} as const

const SLOPE = 0.12
/** Level ground either side of the chasm, so its far lip is as high as its near one. */
const LEVEL_FROM = 314
const LEVEL_TO = 348
const DRIFT_HEIGHT = 5
const CANYON_HEIGHT = 12
const CHASM_DEPTH = 17
const GULLY_SWING = 9.5
/** The bends hold soft snow: not a bog, but slow without a channel. */
const GULLY_BENDS = [190, 282] as const
const SOFT_GULLY = 0.4

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value))
}

/** 0 before `from`, 1 after `to`, eased at both ends. Works for falling ranges too. */
function ease(from: number, to: number, value: number): number {
  const t = clamp01((value - from) / (to - from))
  return t * t * (3 - 2 * t)
}

/** 1 inside a stretch, fading out over `margin` metres beyond each end. */
function within([from, to]: readonly [number, number], margin: number, value: number): number {
  return ease(from - margin, from, value) * ease(to + margin, to, value)
}

function noise(x: number, z: number, layer: number): number {
  return gradientNoise3D(x, layer, z)
}

/** The riding line's x. Zero everywhere except the bends of the gully. */
export function gullyCentre(z: number): number {
  const [from, to] = COURSE.gully
  if (z <= from || z >= to) return 0
  const along = (z - from) / (to - from)
  return Math.sin(along * Math.PI * 3) * GULLY_SWING * ease(0, 0.12, along) * ease(1, 0.88, along)
}

/** Metres of loose snow that Push can clear, on top of the canyon floor. */
export function courseDrift(x: number, z: number): number {
  if (z <= 146 || z >= 164) return 0
  return DRIFT_HEIGHT * ease(148.5, 151.5, z) * ease(163, 157, z) * ease(26, 20, Math.abs(x))
}

/** Depth of unpacked snow, 0 to 1. Boards sink and crawl where it is 1. */
export function coursePowder(_x: number, z: number): number {
  return Math.max(within(COURSE.powder, 4, z), SOFT_GULLY * within(GULLY_BENDS, 8, z))
}

/** Metres from the riding line to the foot of the canyon rock. */
export function canyonHalfWidth(z: number): number {
  return 14 - 5 * ease(162, 182, z)
}

/** How far into the canyon rock this point is: 0 on the floor, 1 on the plateau. */
export function canyonWall(x: number, z: number): number {
  const present = ease(138, 146, z) * ease(308, 298, z)
  if (present === 0) return 0
  const outside = Math.abs(x - gullyCentre(z)) - canyonHalfWidth(z)
  // Eased, because a sharp crease at the foot draws as saw teeth on the mesh.
  return present * ease(-0.5, 8, outside)
}

function groundHeight(x: number, z: number): number {
  const level = Math.max(0, Math.min(LEVEL_TO - LEVEL_FROM, z - LEVEL_FROM))
  const offLine = Math.abs(x - gullyCentre(z))

  // The riding line only undulates; the land grows wilder away from it.
  const wild = ease(5, 24, offLine)
  const calmNearChasm = 1 - within(COURSE.chasm, 14, z)
  let height = -SLOPE * (z - level)
    + noise(x * 0.03, z * 0.035, 3.7) * 1.6 * calmNearChasm
    + noise(x * 0.11, z * 0.11, 1.2) * 0.45 * calmNearChasm
    // Wind-laid dunes, whose shaded sides give open snow its shape.
    + noise(x * 0.05, z * 0.075, 2.4) * 6 * ease(0, 8, offLine) * calmNearChasm
    + noise(x * 0.05, z * 0.06, 9.6) * 1.5 * calmNearChasm
  if (wild > 0) {
    height += wild * Math.pow(Math.abs(noise(x * 0.02, z * 0.02, 0.5)), 1.4) * 13 * calmNearChasm
  }
  // Valley sides hold the run together and keep the eye on it.
  height += ease(16, 74, Math.abs(x)) * (5 + 7 * calmNearChasm)

  const powder = coursePowder(x, z)
  if (powder > 0) height += powder * (0.35 + noise(x * 0.24, z * 0.24, 8.1) * 0.8)

  const wall = canyonWall(x, z)
  if (wall > 0) {
    // Ledges: the rock climbs in uneven steps instead of one smooth ramp.
    const ledges = noise(x * 0.16, z * 0.09, 5.5) * 2.4 * ease(0.35, 1, wall)
    height += wall * CANYON_HEIGHT + ledges
  }
  return height
}

/** Metres the chasm cuts below its rim here; 0 on solid ground. */
export function chasmDepth(x: number, z: number): number {
  const [near, far] = COURSE.chasm
  if (z < near - 12 || z > far + 12) return 0
  // Ragged away from the riding line, dead straight where the jump is judged.
  const ragged = ease(9, 22, Math.abs(x)) * noise(x * 0.09, 0, 6.3) * 9
  const edge = z - ragged
  return CHASM_DEPTH * ease(near, near + 3, edge) * ease(far, far - 3, edge)
}

/** Untouched surface height in metres, snow drifts included. */
export function courseHeight(x: number, z: number): number {
  return groundHeight(x, z) + courseDrift(x, z) - chasmDepth(x, z)
}
