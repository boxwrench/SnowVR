import type * as THREE from 'three'
import type { RiderState } from '../ride/riderMotion'

export interface TrailPoint {
  x: number
  y: number
  z: number
  /** Direction of travel, and metres climbed per metre. */
  heading: number
  slope: number
  grounded: boolean
}

const SPACING = 0.25

export function createTrailPoint(): TrailPoint {
  return { x: 0, y: 0, z: 0, heading: 0, slope: 0, grounded: true }
}

/** The path the rider actually took, jumps included, for followers to repeat. */
export class FollowTrail {
  private readonly points: TrailPoint[]
  private newest = -1
  private length = 0

  public constructor(capacity = 160) {
    this.points = Array.from({ length: capacity }, createTrailPoint)
  }

  /** `back` steps before the newest point. */
  private at(back: number): TrailPoint {
    return this.points[(this.newest - back + this.points.length * 2) % this.points.length]
  }

  public record({ position, heading, grounded }: RiderState): void {
    if (this.length > 0) {
      const last = this.at(0)
      const dx = position.x - last.x
      const dy = position.y - last.y
      const dz = position.z - last.z
      const moved = Math.hypot(dx, dy, dz)
      if (moved < SPACING) return
      // A fast frame covers several points: fill them in along the way.
      const steps = Math.min(this.points.length, Math.floor(moved / SPACING))
      const across = Math.hypot(dx, dz)
      const direction = across > 0.05 ? Math.atan2(dx, dz) : heading
      const { x, y, z } = last
      for (let i = 1; i <= steps; i += 1) {
        const t = (i * SPACING) / moved
        this.push(x + dx * t, y + dy * t, z + dz * t, direction, across > 0.05 ? dy / across : 0, grounded)
      }
      return
    }
    this.push(position.x, position.y, position.z, heading, 0, grounded)
  }

  private push(x: number, y: number, z: number, heading: number, slope: number, grounded: boolean): void {
    this.newest = (this.newest + 1) % this.points.length
    this.length = Math.min(this.points.length, this.length + 1)
    const point = this.points[this.newest]
    point.x = x
    point.y = y
    point.z = z
    point.heading = heading
    point.slope = slope
    point.grounded = grounded
  }

  /** Where the rider was this many metres ago, carried on backwards if unknown. */
  public sample(metresBehind: number, out: TrailPoint): TrailPoint {
    if (this.length === 0) return out
    const steps = metresBehind / SPACING
    const near = Math.min(this.length - 1, Math.floor(steps))
    const far = Math.min(this.length - 1, near + 1)
    const a = this.at(near)
    const b = this.at(far)
    const t = Math.min(1, steps - near)
    out.x = a.x + (b.x - a.x) * t
    out.y = a.y + (b.y - a.y) * t
    out.z = a.z + (b.z - a.z) * t
    out.heading = a.heading
    out.slope = a.slope
    out.grounded = a.grounded
    const missing = metresBehind - (this.length - 1) * SPACING
    if (missing > 0) {
      out.x -= Math.sin(b.heading) * missing
      out.z -= Math.cos(b.heading) * missing
      out.grounded = true
    }
    return out
  }

  /** Forgets everything since the rider was at a place, so nobody follows them into a chasm. */
  public rewindTo({ x, y, z }: THREE.Vector3): void {
    while (this.length > 0) {
      const last = this.at(0)
      if (Math.hypot(last.x - x, last.z - z) <= SPACING * 2) return
      this.newest = (this.newest - 1 + this.points.length) % this.points.length
      this.length -= 1
    }
    // Longer ago than the trail remembers: start afresh from there.
    this.clear()
    this.push(x, y, z, 0, 0, true)
  }

  public clear(): void {
    this.length = 0
    this.newest = -1
  }
}
