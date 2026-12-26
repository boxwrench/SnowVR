import { createNoiseLayer } from '../snow/terrainMath'
import { type Course, MOUNTAIN, type Stretch } from './courses'

/** The course being ridden. Replaced only by `commitCourse`, along with its baked map. */
export let COURSE: Course = MOUNTAIN

export function setCourse(course: Course): void {
  COURSE = course
}

const SLOPE = 0.12
/** Level ground either side of a chasm, so its far lip is as high as its near one. */
const LEVEL_MARGIN = 6
const DRIFT_HEIGHT = 5
const CANYON_HEIGHT = 12
const CHASM_DEPTH = 17
const GULLY_SWING = 9.5
/** The bends hold soft snow: not a bog, but slow without a channel. Starts and ends this far in. */
const BENDS_FROM = 10
const BENDS_TO = 8
const SOFT_GULLY = 0.4
const ICE_HALF_WIDTH = 5.5
const ICE_BED = 0.8
const BANK_POWDER = 0.7
const KICKER_LENGTH = 9
const KICKER_BACK = 2.5

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value))
}

/** 0 before `from`, 1 after `to`, eased at both ends. Works for falling ranges too. */
function ease(from: number, to: number, value: number): number {
  const t = clamp01((value - from) / (to - from))
  return t * t * (3 - 2 * t)
}

/** One layer for each feature, so each can remember where it was last asked. */
const LAND = createNoiseLayer(3.7)
const BUMPS = createNoiseLayer(1.2)
const DUNES = createNoiseLayer(2.4)
const ROLLS = createNoiseLayer(9.6)
const PEAKS = createNoiseLayer(0.5)
const PILLOWS = createNoiseLayer(8.1)
const LEDGES = createNoiseLayer(5.5)
const RIMS = createNoiseLayer(6.3)

/**
 * How far inside any of the stretches `z` is, 0 to 1, each first drawn in by the
 * given metres at its ends. Asked for every point of a course, so it allocates nothing.
 */
function inside(stretches: readonly Stretch[], margin: number, z: number, start = 0, end = 0): number {
  let result = 0
  for (let i = 0; i < stretches.length; i += 1) {
    const from = stretches[i][0] + start
    const to = stretches[i][1] - end
    if (z <= from - margin || z >= to + margin) continue
    result = Math.max(result, ease(from - margin, from, z) * ease(to + margin, to, z))
  }
  return result
}

/** The riding line's x. Zero everywhere except the bends of a gully. */
export function gullyCentre(z: number, course: Course = COURSE): number {
  for (const [from, to] of course.gullies) {
    if (z <= from || z >= to) continue
    const along = (z - from) / (to - from)
    return Math.sin(along * Math.PI * 3) * GULLY_SWING * ease(0, 0.12, along) * ease(1, 0.88, along)
  }
  return 0
}

/** Metres of loose snow that Push can clear, on top of the canyon floor. */
export function courseDrift(x: number, z: number, course: Course = COURSE): number {
  for (const [from, to] of course.walls) {
    if (z <= from - 4 || z >= to + 6) continue
    return DRIFT_HEIGHT * ease(from - 1.5, from + 1.5, z) * ease(to + 5, to - 1, z) * ease(26, 20, Math.abs(x))
  }
  return 0
}

/** Slick natural ice, 0 to 1: a river following the bends. */
export function courseIce(x: number, z: number, course: Course = COURSE): number {
  if (!course.ice) return 0
  const along = inside(course.ice, 5, z)
  return along === 0 ? 0 : along * ease(ICE_HALF_WIDTH + 0.7, ICE_HALF_WIDTH - 0.5, Math.abs(x - gullyCentre(z, course)))
}

/** Deep snow heaped along both banks of the ice. */
function icyBanks(x: number, z: number, course: Course): number {
  if (!course.ice) return 0
  const along = inside(course.ice, 5, z, 6, 6)
  if (along === 0) return 0
  const off = Math.abs(x - gullyCentre(z, course))
  return BANK_POWDER * along * ease(ICE_HALF_WIDTH + 0.7, ICE_HALF_WIDTH + 4.5, off) * ease(22, 15, off)
}

/** Depth of unpacked snow, 0 to 1. Boards sink and crawl where it is 1. */
export function coursePowder(x: number, z: number, course: Course = COURSE): number {
  return Math.max(
    inside(course.powders, 4, z),
    course.firm ? 0 : SOFT_GULLY * inside(course.gullies, 8, z, BENDS_FROM, BENDS_TO),
    icyBanks(x, z, course),
  )
}

/** The canyon whose rock reaches here, if any. It rises over 8 m and sinks away over 10. */
export function canyonAt(z: number, { canyons }: Course = COURSE): Stretch | null {
  for (let i = 0; i < canyons.length; i += 1) {
    if (z > canyons[i][0] - 8 && z < canyons[i][1] + 10) return canyons[i]
  }
  return null
}

/** Metres from the riding line to the foot of the canyon rock. */
export function canyonHalfWidth(z: number, course: Course = COURSE): number {
  const canyon = canyonAt(z, course)
  // Beside a river of ice there is room to slide wide into snow, not stone.
  return canyon ? 14 - (course.ice ? 1 : 5) * ease(canyon[0] + 16, canyon[0] + 36, z) : 14
}

/** How far into the canyon rock this point is: 0 on the floor, 1 on the plateau. */
export function canyonWall(x: number, z: number, course: Course = COURSE): number {
  const canyon = canyonAt(z, course)
  if (!canyon) return 0
  const present = ease(canyon[0] - 8, canyon[0], z) * ease(canyon[1] + 10, canyon[1], z)
  if (present === 0) return 0
  const outside = Math.abs(x - gullyCentre(z, course)) - canyonHalfWidth(z, course)
  // Eased, because a sharp crease at the foot draws as saw teeth on the mesh.
  return present * ease(-0.5, 8, outside)
}

/** Height of a snow jump: steepening to its lip, then falling away. */
function kickerHeight(x: number, z: number, course: Course): number {
  for (const kicker of course.kickers) {
    const before = kicker.z - z
    if (before >= KICKER_LENGTH || before <= -KICKER_BACK) continue
    const along = before >= 0 ? Math.pow(1 - before / KICKER_LENGTH, 1.6) : ease(-KICKER_BACK, 0, before)
    return kicker.height * along * ease(6, 3.5, Math.abs(x - gullyCentre(z, course)))
  }
  return 0
}

function groundHeight(x: number, z: number, course: Course): number {
  let level = 0
  for (const [near, far] of course.chasms) {
    const from = near - LEVEL_MARGIN
    level += Math.max(0, Math.min(far + LEVEL_MARGIN - from, z - from))
  }
  const offLine = Math.abs(x - gullyCentre(z, course))

  // The riding line only undulates; the land grows wilder away from it.
  const wild = ease(5, 24, offLine)
  const calmNearChasm = 1 - inside(course.chasms, 14, z)
  // Water froze level here, so a fast board stays on the ice.
  const even = course.ice ? 1 - inside(course.ice, 16, z) * ease(18, 9, offLine) : 1
  let height = -SLOPE * (z - level)
  if (calmNearChasm > 0) {
    height = height
      + LAND(x * 0.03, z * 0.035) * 1.6 * calmNearChasm * even
      + BUMPS(x * 0.11, z * 0.11) * 0.45 * calmNearChasm * even
      // Wind-laid dunes, whose shaded sides give open snow its shape.
      + DUNES(x * 0.05, z * 0.075) * 6 * ease(0, 8, offLine) * calmNearChasm * even
      + ROLLS(x * 0.05, z * 0.06) * 1.5 * calmNearChasm * even
  }
  if (wild > 0 && calmNearChasm > 0) {
    height += wild * Math.pow(Math.abs(PEAKS(x * 0.02, z * 0.02)), 1.4) * 13 * calmNearChasm
  }
  // Valley sides hold the run together and keep the eye on it.
  height += ease(16, 74, Math.abs(x)) * (5 + 7 * calmNearChasm)

  const powder = coursePowder(x, z, course)
  if (powder > 0) height += powder * (0.35 + PILLOWS(x * 0.24, z * 0.24) * 0.8)

  // The ice lies in a shallow bed, whose sides are too gentle to be thrown off.
  if (course.ice) height -= ICE_BED * inside(course.ice, 16, z) * ease(ICE_HALF_WIDTH + 6, ICE_HALF_WIDTH - 2, offLine)

  const wall = canyonWall(x, z, course)
  if (wall > 0) {
    // Ledges: the rock climbs in uneven steps instead of one smooth ramp.
    const ledges = LEDGES(x * 0.16, z * 0.09) * 2.4 * ease(0.35, 1, wall)
    height += wall * CANYON_HEIGHT + ledges
  }
  return height + kickerHeight(x, z, course)
}

/** Metres a chasm cuts below its rim here; 0 on solid ground. */
export function chasmDepth(x: number, z: number, course: Course = COURSE): number {
  for (const [near, far] of course.chasms) {
    if (z < near - 12 || z > far + 12) continue
    // Ragged away from the riding line, dead straight where the jump is judged.
    const ragged = ease(9, 22, Math.abs(x)) * RIMS(x * 0.09, 0) * 9
    const edge = z - ragged
    return CHASM_DEPTH * ease(near, near + 3, edge) * ease(far, far - 3, edge)
  }
  return 0
}

/** Untouched surface height in metres, snow drifts included. */
export function courseHeight(x: number, z: number, course: Course = COURSE): number {
  return groundHeight(x, z, course) + courseDrift(x, z, course) - chasmDepth(x, z, course)
}
