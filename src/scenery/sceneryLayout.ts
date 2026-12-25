import { canyonHalfWidth, COURSE, courseHeight, gullyCentre } from '../course/courseProfile'
import { gradientNoise3D } from '../snow/terrainMath'
import { createRandom } from './lowPoly'

export type SceneryKind = 'pine' | 'rock' | 'arch' | 'igloo' | 'flag'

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
  if (kind === 'rock') return [{ x, z, radius: 0.62 * scale, height: 0.8 * scale, shape: 'block' }]
  if (kind === 'igloo') return [{ x, z, radius: 3 * scale, height: 2.7 * scale, shape: 'dome' }]
  if (kind === 'flag') {
    return [z, z + FLAG_GAP].map((at) => ({ x, z: at, radius: 0.15, height: 3.6, shape: 'block' as const }))
  }
  return [-1, 1].map((side) => ({
    x: x + Math.cos(turn) * side * ARCH_SPAN * scale,
    z: z - Math.sin(turn) * side * ARCH_SPAN * scale,
    radius: 1.6 * scale,
    height: 6 * scale,
    shape: 'block' as const,
  }))
}

function steepness(x: number, z: number): number {
  return Math.hypot(courseHeight(x + 1, z) - courseHeight(x - 1, z), courseHeight(x, z + 1) - courseHeight(x, z - 1)) / 2
}

export function createLayout(): SceneryItem[] {
  const random = createRandom(11)
  const items: SceneryItem[] = []
  const between = (low: number, high: number) => low + (high - low) * random()

  // Canyon walls of stacked blocks, larger as they climb.
  for (const side of [-1, 1]) {
    for (let z = 149; z < 300; z += 3.1) {
      for (const tier of [0, 1]) {
        const scale = between(3, 4.6) + tier * between(0.8, 2.4)
        const at = z + between(-1, 1)
        const offset = canyonHalfWidth(at) + 3.2 + scale * 0.62 + tier * between(3.5, 5.5) + between(0, 1)
        items.push({ kind: 'rock', x: gullyCentre(at) + side * offset, z: at, scale, turn: between(0, 6.28) })
      }
    }
  }

  // Loose boulders in the open.
  for (let tries = 0, placed = 0; tries < 200 && placed < 26; tries += 1) {
    const z = between(-20, 520)
    if (z > 130 && z < 350) continue
    const scale = between(1, 2.6)
    items.push({ kind: 'rock', x: (random() < 0.5 ? -1 : 1) * between(10, 40), z, scale, turn: between(0, 6.28) })
    placed += 1
  }

  // Ice arches the run passes under, beyond the chasm.
  const arches = [[350, 1], [362, 1.12], [375, 0.95], [389, 1.2], [404, 1]] as const
  for (const [z, scale] of arches) items.push({ kind: 'arch', x: 0, z, scale, turn: between(-0.12, 0.12) })

  // The village: igloos facing the run, with bunting strung in front.
  const igloos = [[-17, 428], [19, 434], [-20, 442], [17.5, 449], [-17, 456], [21, 464], [-19, 471]] as const
  for (const [x, z] of igloos) {
    items.push({ kind: 'igloo', x, z, scale: between(0.95, 1.25), turn: -Math.sign(x) * (Math.PI / 2 + between(-0.3, 0.3)) })
  }
  for (const x of [-10, 10]) {
    for (let i = 0; i < 6; i += 1) items.push({ kind: 'flag', x, z: 420 + i * FLAG_GAP, scale: 1, turn: 0 })
  }

  // Pines grow in groves, off the rock and away from the glacier.
  const pines: SceneryItem[] = []
  for (let tries = 0; tries < 6000 && pines.length < 230; tries += 1) {
    const z = between(-55, 530)
    const x = (random() < 0.5 ? -1 : 1) * (10 + Math.pow(random(), 1.4) * 62)
    const scale = between(0.7, 1.75)
    const offset = Math.abs(x - gullyCentre(z)) - 1.5 * scale
    if (offset < 8) continue
    if (z > 308 && z < 412) continue
    if (z > 136 && z <= 308 && offset < canyonHalfWidth(z) + 17) continue
    if (z >= 412 && z < 480 && Math.abs(x) < 26) continue
    if (gradientNoise3D(x * 0.045, 5.2, z * 0.045) < -0.06) continue
    if (steepness(x, z) > 0.75) continue
    if (pines.some((other) => Math.hypot(other.x - x, other.z - z) < 1.5 * (other.scale + scale))) continue
    pines.push({ kind: 'pine', x, z, scale, turn: between(0, 6.28) })
  }
  return [...items, ...pines].filter(({ z }) => z < COURSE.endZ - 5)
}

export const SCENERY: readonly SceneryItem[] = createLayout()

/** Height of a solid above the ground at a distance from its middle. */
export function solidHeight(solid: Solid, distance: number): number {
  const t = distance / solid.radius
  if (t >= 1) return 0
  if (solid.shape === 'cone') return solid.height * (1 - t)
  if (solid.shape === 'dome') return solid.height * Math.sqrt(1 - t * t)
  return solid.height * Math.min(1, (1 - t) * 4)
}
