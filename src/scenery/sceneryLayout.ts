import { canyonAt, canyonHalfWidth, COURSE, courseHeight, gullyCentre } from '../course/courseProfile'
import type { Course, Stretch } from '../course/courses'
import { gradientNoise3D } from '../snow/terrainMath'
import { createRandom } from './lowPoly'

export type SceneryKind = 'pine' | 'rock' | 'mesa' | 'serac' | 'hoodoo' | 'arch' | 'igloo' | 'flag' | 'lantern'

export interface SceneryItem {
  readonly kind: SceneryKind
  readonly x: number
  readonly z: number
  readonly scale: number
  readonly turn: number
}

/** A standing obstacle: its footprint, and how tall it is. */
export interface Solid {
  readonly x: number
  readonly z: number
  readonly radius: number
  readonly height: number
  readonly shape: 'cone' | 'block' | 'dome'
}

/** Half the span of an arch of scale 1, to the middle of its legs. */
export const ARCH_SPAN = 11
export const FLAG_GAP = 9
export const PINE_HEIGHT = 5.4

export function solidsOf({ kind, x, z, scale, turn }: SceneryItem): Solid[] {
  if (kind === 'pine') return [{ x, z, radius: 1.5 * scale, height: PINE_HEIGHT * scale, shape: 'cone' }]
  if (kind === 'hoodoo') return [{ x, z, radius: 1.9 * scale, height: 7.5 * scale, shape: 'block' }]
  if (kind === 'rock' || kind === 'mesa' || kind === 'serac') return [{ x, z, radius: 0.62 * scale, height: 0.8 * scale, shape: 'block' }]
  if (kind === 'igloo') return [{ x, z, radius: 3 * scale, height: 2.7 * scale, shape: 'dome' }]
  if (kind === 'flag') {
    return [z, z + FLAG_GAP].map((at) => ({ x, z: at, radius: 0.15, height: 3.6, shape: 'block' as const }))
  }
  if (kind === 'lantern') return [{ x, z, radius: 0.2, height: 3, shape: 'block' }]
  return [-1, 1].map((side) => ({
    x: x + Math.cos(turn) * side * ARCH_SPAN * scale,
    z: z - Math.sin(turn) * side * ARCH_SPAN * scale,
    radius: 1.6 * scale,
    height: 6 * scale,
    shape: 'block' as const,
  }))
}

function steepness(x: number, z: number, course: Course): number {
  const height = (px: number, pz: number) => courseHeight(px, pz, course)
  return Math.hypot(height(x + 1, z) - height(x - 1, z), height(x, z + 1) - height(x, z - 1)) / 2
}

const inside = (stretch: Stretch | null, z: number, margin = 0) =>
  stretch !== null && z > stretch[0] - margin && z < stretch[1] + margin

/** A chasm's edges wander this far. */
const CHASM_MARGIN = 12
/** Nothing solid stands where a rider may slide off the ice. */
const SLIDE_ROOM = 18
/** Room kept around whatever the player should find. */
const FINDABLE = 5

export function createLayout(course: Course = COURSE): SceneryItem[] {
  const { canyons, chasms, scenery } = course
  const stone = course.desert ? 'mesa' : course.glacier ? 'serac' : 'rock'
  const random = createRandom(scenery.seed)
  const items: SceneryItem[] = []
  const between = (low: number, high: number) => low + (high - low) * random()
  const overChasm = (z: number) => chasms.some((chasm) => inside(chasm, z, CHASM_MARGIN))
  const lost = [...course.birds.filter(({ joinsAt }) => joinsAt === 'lost'), course.tape]
  const hides = (x: number, z: number, radius: number) =>
    lost.some((thing) => Math.hypot(thing.x + gullyCentre(thing.z, course) - x, thing.z - z) < FINDABLE + radius)

  const besideIce = (x: number, z: number) =>
    (course.ice ?? []).some((river) => inside(river, z, 8)) && Math.abs(x - gullyCentre(z, course)) < SLIDE_ROOM

  // Canyon walls of stacked blocks, larger as they climb.
  for (const canyon of canyons) {
    for (const side of [-1, 1]) {
      for (let z = canyon[0] + 3; z < canyon[1] + 2; z += 3.1) {
        for (const tier of [0, 1]) {
          const scale = between(3, 4.6) + tier * between(0.8, 2.4)
          const at = z + between(-1, 1)
          const offset = canyonHalfWidth(at, course) + 3.2 + scale * 0.62 + tier * between(3.5, 5.5) + between(0, 1)
          items.push({ kind: stone, x: gullyCentre(at, course) + side * offset, z: at, scale, turn: between(0, 6.28) })
        }
      }
    }
  }

  // Loose boulders in the open.
  for (let tries = 0, placed = 0; tries < 200 && placed < 26; tries += 1) {
    const z = between(-20, 520)
    if (inside(scenery.tidy, z) || overChasm(z) || (course.desert && canyonAt(z, course))) continue
    const scale = between(1, 2.6)
    const x = (random() < 0.5 ? -1 : 1) * between(10, 40)
    const turn = between(0, 6.28)
    if (hides(x, z, scale) || besideIce(x, z)) continue
    items.push({ kind: stone, x, z, scale, turn })
    placed += 1
  }

  for (const [z, scale] of scenery.arches) items.push({ kind: 'arch', x: gullyCentre(z, course), z, scale, turn: between(-0.12, 0.12) })

  for (const [x, z, scale] of scenery.hoodoos ?? []) items.push({ kind: 'hoodoo', x, z, scale, turn: between(0, 6.28) })

  // The village: igloos facing the run, with bunting strung in front.
  const igloos = [[-17, 428], [19, 434], [-20, 442], [17.5, 449], [-17, 456], [21, 464], [-19, 471]] as const
  for (const [x, z] of igloos) {
    items.push({ kind: 'igloo', x, z, scale: between(0.95, 1.25), turn: -Math.sign(x) * (Math.PI / 2 + between(-0.3, 0.3)) })
  }
  for (const x of [-10, 10]) {
    for (let i = 0; i < 6; i += 1) items.push({ kind: 'flag', x, z: 420 + i * FLAG_GAP, scale: 1, turn: 0 })
  }
  for (const z of scenery.bunting) {
    for (const x of [-8.5, 8.5]) items.push({ kind: 'flag', x, z, scale: 1, turn: 0 })
  }
  for (const z of scenery.lanterns) {
    for (const side of [-1, 1]) {
      const at = z + side * 4
      items.push({ kind: 'lantern', x: gullyCentre(at, course) + side * 7.8, z: at, scale: 1, turn: side * 0.4 })
    }
  }

  // Pines grow in groves, off the rock and away from the glacier.
  const pines: SceneryItem[] = []
  const lights = items.filter(({ kind }) => kind === 'lantern' || kind === 'hoodoo')
  for (let tries = 0; tries < 6000 && pines.length < scenery.pines; tries += 1) {
    const z = between(-55, 530)
    const x = (random() < 0.5 ? -1 : 1) * (10 + Math.pow(random(), 1.4) * 62)
    const scale = between(0.7, 1.75)
    const offset = Math.abs(x - gullyCentre(z, course)) - 1.5 * scale
    if (offset < 8) continue
    if (inside(scenery.bare, z) || overChasm(z)) continue
    if (canyons.some((canyon) => z > canyon[0] - 10 && z <= canyon[1] + 10) && offset < canyonHalfWidth(z, course) + 17) continue
    if (z >= 412 && z < 480 && Math.abs(x) < 26) continue
    if (gradientNoise3D(x * 0.045, 5.2, z * 0.045) < scenery.thicket) continue
    if (steepness(x, z, course) > 0.75) continue
    if (hides(x, z, 1.5 * scale) || besideIce(x, z)) continue
    if (lights.some((light) => Math.hypot(light.x - x, light.z - z) < 1.5 * scale + (light.kind === 'hoodoo' ? 3 : 0.6))) continue
    if (pines.some((other) => Math.hypot(other.x - x, other.z - z) < 1.5 * (other.scale + scale))) continue
    pines.push({ kind: 'pine', x, z, scale, turn: between(0, 6.28) })
  }
  return [...items, ...pines].filter(({ z }) => z < course.endZ - 5)
}

/** What stands on the course being ridden. Replaced only by `commitCourse`. */
export let SCENERY: readonly SceneryItem[] = createLayout()

export function setScenery(items: readonly SceneryItem[]): void {
  SCENERY = items
}

/** Height of a solid above the ground at a distance from its middle. */
export function solidHeight(solid: Solid, distance: number): number {
  const t = distance / solid.radius
  if (t >= 1) return 0
  if (solid.shape === 'cone') return solid.height * (1 - t)
  if (solid.shape === 'dome') return solid.height * Math.sqrt(1 - t * t)
  return solid.height * Math.min(1, (1 - t) * 4)
}
