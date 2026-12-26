import type * as THREE from 'three'
import { sampleCourse } from '../course/courseMap'
import { COURSE } from '../course/courseProfile'
import { type IceRibbon, RIBBON_PIECE } from '../ride/IceRibbon'
import type { RiderState } from '../ride/riderMotion'
import type { RideSurface } from '../ride/RideSurface'
import type { ShapeQueue } from '../snow/ShapeQueue'
import { createShape, type PowerId, resizeRamp, type SnowShape } from '../snow/snowShape'

/** How far ahead a cast looks for the obstacle it is probably meant for. */
const SEEK = 45
const FARTHEST = 22
const PAINT_REACH = 20
const PAINT_STEP = 3.5
/** Metres of snow in front of the rider that a growing ramp leaves alone. */
const CLEAR_AHEAD = 1
const RIBBON_STEP = RIBBON_PIECE - 0.4
/** Metres of fall within 4 m that mark a chasm, not a ledge or a ramp's back. */
const CHASM_DROP = 8
/** Ground this far below the ice's level counts as a gap to bridge. */
const GAP = 2
/** Along a river of ice a groove is shallow, so it is seen over with ease and never a ramp out of the snow. */
const GROOVE_DEPTH = 0.14
const GROOVE_FROM = 16
const FAR_SIDE = 40
const STEEPEST_ICE = 0.15

/** Decides where a cast lands and hands it to the snow, or to the ice ribbon. */
export class Caster {
  /** Casts and painted pieces so far, and the power last used. */
  public casts = 0
  public lastPower: PowerId = 'raise'
  /** How strong the character's Push is; 1 is as usual. */
  public muscle = 1

  private live: SnowShape | null = null
  private painting = false
  private lastX = 0
  private lastZ = 0
  private level = 0

  public constructor(
    private readonly shapes: ShapeQueue,
    private readonly ribbon: IceRibbon,
    private readonly surface: RideSurface,
  ) {}

  /** Distance ahead to the foot of a drift, or to the brink of a chasm. */
  private seek(rider: RiderState, what: 'drift' | 'drop'): number | null {
    const sin = Math.sin(rider.heading)
    const cos = Math.cos(rider.heading)
    const { x, z } = rider.position
    const start = this.surface.getSnowHeight(x, z)
    for (let d = 0.5; d <= SEEK; d += 0.5) {
      const px = x + sin * d
      const pz = z + cos * d
      if (what === 'drift') {
        if (sampleCourse(1, px, pz) > 0.4) return d
        continue
      }
      const height = this.surface.getSnowHeight(px, pz)
      // Rock in the way: whatever lies beyond is not on this path.
      if (height > start + 3) return null
      const beyond = this.surface.getSnowHeight(px + sin * 4, pz + cos * 4)
      if (height - beyond <= CHASM_DROP) continue
      // Found within a few metres; now walk up to the very edge.
      let edge = d
      while (this.surface.getSnowHeight(x + sin * (edge + 0.5), z + cos * (edge + 0.5)) > height - 0.5) {
        edge += 0.5
      }
      return edge
    }
    return null
  }

  /**
   * Where a sized cast would go. Ramps and shockwaves always follow the way the
   * rider is heading, and reach for a wall or chasm in the way, so a rough aim
   * still does what was meant.
   */
  public plan(
    power: PowerId,
    strength: number,
    rider: RiderState,
    aim: THREE.Vector3,
    out?: SnowShape,
  ): SnowShape {
    const sin = Math.sin(rider.heading)
    const cos = Math.cos(rider.heading)
    const { x, z } = rider.position
    const shape = createShape(power, x, z, rider.heading, strength, out)
    if (power === 'push') {
      shape.length *= this.muscle
      shape.width *= this.muscle
    }
    const nearest = 4 + 0.5 * Math.hypot(rider.velocity.x, rider.velocity.z)
    const aimed = (aim.x - x) * sin + (aim.z - z) * cos
    // A shockwave starts at the rider, so it always hits what is right in front.
    let distance = power === 'push' ? nearest : Math.max(nearest, Math.min(FARTHEST, aimed))

    const wall = this.seek(rider, 'drift')
    if (power === 'push' && wall !== null) {
      distance = Math.max(0.5, wall - 3)
    } else if (power === 'raise') {
      const edge = this.seek(rider, 'drop')
      // The lip goes just past the wall's face, or right at the brink.
      const lip = wall !== null ? wall + 3.5 : edge !== null ? edge - 0.5 : null
      if (lip !== null) distance = Math.max(2, lip - shape.length)
    }
    shape.x = x + sin * distance
    shape.z = z + cos * distance
    return shape
  }

  public fire(power: PowerId, strength: number, rider: RiderState, aim: THREE.Vector3): SnowShape {
    const shape = this.shapes.add(this.plan(power, strength, rider, aim))
    this.live = shape
    this.casts += 1
    this.lastPower = power
    return shape
  }

  /** Enlarges the ramp just cast, toward the rider but never under them. */
  public swell(strength: number, rider: RiderState): void {
    const shape = this.live
    if (shape === null || shape.kind !== 'raise') return
    const sin = Math.sin(shape.heading)
    const cos = Math.cos(shape.heading)
    const lipX = shape.x + sin * shape.length
    const lipZ = shape.z + cos * shape.length
    const room = (lipX - rider.position.x) * sin + (lipZ - rider.position.z) * cos - CLEAR_AHEAD
    if (!resizeRamp(shape, strength, room)) return
    shape.x = lipX - sin * shape.length
    shape.z = lipZ - cos * shape.length
    this.shapes.refresh(shape)
  }

  /** Extends the current stroke toward the aim. Returns how many pieces it laid. */
  public paint(power: PowerId, rider: RiderState, aim: THREE.Vector3): number {
    const { position, velocity } = rider
    if (!this.painting) {
      this.painting = true
      // Strokes begin at the board, so ice is underfoot straight away.
      // A channel starts further on, or it would dig the rider into a hole.
      const ahead = power === 'carve' ? 3 : 1
      this.lastX = position.x + Math.sin(rider.heading) * ahead
      this.lastZ = position.z + Math.cos(rider.heading) * ahead
      this.level = position.y
      if (!rider.grounded) {
        // Meet the rider a moment from now, just under where they will be.
        const t = 0.25
        this.level = position.y + Math.min(0, velocity.y) * t - 7 * t * t - 0.4
        this.lastX = position.x + velocity.x * t * 0.5
        this.lastZ = position.z + velocity.z * t * 0.5
      }
    }

    let dx = aim.x - position.x
    let dz = aim.z - position.z
    const reach = Math.hypot(dx, dz)
    const limit = Math.min(1, PAINT_REACH / Math.max(reach, 0.01))
    const targetX = position.x + dx * limit
    const targetZ = position.z + dz * limit

    let laid = 0
    while (laid < 12) {
      dx = targetX - this.lastX
      dz = targetZ - this.lastZ
      const left = Math.hypot(dx, dz)
      const ground = this.surface.getSnowHeight(this.lastX, this.lastZ)
      const overGap = power === 'freeze' && ground < this.level - GAP
      const step = overGap ? RIBBON_STEP : PAINT_STEP
      // Behind the board is behind the stroke: never paint back over it.
      const ahead = dx * Math.sin(rider.heading) + dz * Math.cos(rider.heading)
      if (left < step || ahead < 0) break
      const heading = Math.atan2(dx, dz)
      const nextX = this.lastX + (dx / left) * step
      const nextZ = this.lastZ + (dz / left) * step
      if (overGap) {
        const slope = this.slopeToFarSide(dx / left, dz / left)
        this.ribbon.extend(
          (this.lastX + nextX) / 2,
          this.level + (slope * step) / 2,
          (this.lastZ + nextZ) / 2,
          heading,
          slope,
        )
        this.level += slope * step
      } else {
        const shape = createShape(power, this.lastX, this.lastZ, heading, 1)
        const { lastZ } = this
        if (power === 'carve' && COURSE.ice?.some(([from, to]) => lastZ > from - GROOVE_FROM && lastZ < to + GROOVE_FROM)) {
          shape.height *= GROOVE_DEPTH
        }
        this.shapes.add(shape)
        if (rider.grounded || ground > this.level - GAP) this.level = ground
        // The next stretch may open over a gap: begin the bridge on solid ground.
        if (power === 'freeze' && this.surface.getSnowHeight(nextX, nextZ) < ground - GAP) {
          for (let d = RIBBON_PIECE / 2; d < PAINT_STEP; d += RIBBON_STEP) {
            this.ribbon.extend(
              this.lastX + (dx / left) * d, this.level, this.lastZ + (dz / left) * d, heading,
            )
          }
        }
      }
      this.lastX = nextX
      this.lastZ = nextZ
      laid += 1
    }
    if (laid > 0) {
      this.casts += laid
      this.lastPower = power
    }
    return laid
  }

  /** Grade that brings the ice level with the snow beyond the gap, if any is in reach. */
  private slopeToFarSide(dirX: number, dirZ: number): number {
    for (let d = 1; d <= FAR_SIDE; d += 1) {
      const height = this.surface.getSnowHeight(this.lastX + dirX * d, this.lastZ + dirZ * d)
      if (height < this.level - GAP) continue
      // Partway up the far wall is not yet the far side.
      const beyond = this.surface.getSnowHeight(this.lastX + dirX * (d + 1), this.lastZ + dirZ * (d + 1))
      if (beyond - height > 0.25) continue
      return Math.max(-STEEPEST_ICE, Math.min(STEEPEST_ICE, (height - this.level) / d))
    }
    return 0
  }

  /** Ends the stroke; the next one starts at the board again. */
  public release(): void {
    this.painting = false
  }
}
