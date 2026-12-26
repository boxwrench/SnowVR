import type * as THREE from 'three'
import { getCourseHeight, sampleCourse } from '../course/courseMap'
import type { RideableDeformationField } from '../snow/RideableDeformationField'
import type { IceRibbon } from './IceRibbon'
import type { Ground } from './riderMotion'

/** Everything a board can ride: the snow, and any ice hanging above it. */
export class RideSurface implements Ground {
  public constructor(
    private readonly snow: RideableDeformationField,
    private readonly ribbon: IceRibbon,
  ) {}

  public getHeight(x: number, z: number, y: number): number {
    const snow = this.getStandingHeight(x, z)
    const ice = this.ribbon.heightAt(x, z, y)
    return ice !== null && ice > snow ? ice : snow
  }

  /** The snow with trees and rocks standing on it. */
  public readonly getStandingHeight = (x: number, z: number): number =>
    this.snow.getHeight(x, z) + sampleCourse(2, x, z)

  public getUntouchedHeight(x: number, z: number): number {
    return getCourseHeight(x, z) + sampleCourse(2, x, z)
  }

  private onRibbon(x: number, z: number, y: number): boolean {
    const ice = this.ribbon.heightAt(x, z, y)
    return ice !== null && ice > this.snow.getHeight(x, z)
  }

  public getNormal(x: number, z: number, target: THREE.Vector3, y: number): THREE.Vector3 {
    if (this.onRibbon(x, z, y)) return target.set(0, 1, 0)
    this.snow.getNormal(x, z, target)
    const reach = 0.5
    const east = sampleCourse(2, x + reach, z)
    const west = sampleCourse(2, x - reach, z)
    const south = sampleCourse(2, x, z + reach)
    const north = sampleCourse(2, x, z - reach)
    if (east + west + south + north === 0) return target
    // Something solid is here, so slide around it instead of stopping dead.
    const height = this.getStandingHeight
    return target.set(
      height(x - reach, z) - height(x + reach, z),
      reach * 2,
      height(x, z - reach) - height(x, z + reach),
    ).normalize()
  }

  public getIce(x: number, z: number, y: number): number {
    return this.onRibbon(x, z, y) ? 1 : this.snow.getIce(x, z)
  }

  public getWetness(x: number, z: number): number {
    return this.snow.getWetness(x, z)
  }

  public getPowder(x: number, z: number): number {
    // Pressed snow is firm enough to ride however deep it was.
    return Math.max(0, sampleCourse(3, x, z)) * (1 - Math.min(1, this.snow.getPacked(x, z) * 1.5))
  }

  private naturalIce(x: number, z: number): number {
    return Math.max(0, -sampleCourse(3, x, z))
  }

  /** Glacier ice nobody has carved, 0 to 1: the board slides where it will. */
  public getSlick(x: number, z: number): number {
    const ice = this.naturalIce(x, z)
    return ice === 0 ? 0 : ice * (1 - Math.min(1, this.snow.getPacked(x, z) * 1.5))
  }

  /** A groove carved in glacier ice, 0 to 1: it holds the board, and lets it fly. */
  public getGroove(x: number, z: number): number {
    const ice = this.naturalIce(x, z)
    return ice === 0 ? 0 : Math.min(1, ice * 1.5) * Math.min(1, this.snow.getPacked(x, z) * 1.5)
  }

  /** The snow alone, ignoring any bridge. */
  public getSnowHeight(x: number, z: number): number {
    return this.snow.getHeight(x, z)
  }
}
