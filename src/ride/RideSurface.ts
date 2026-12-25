import type * as THREE from 'three'
import { sampleCourse } from '../course/courseMap'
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
    const snow = this.snow.getHeight(x, z)
    const ice = this.ribbon.heightAt(x, z, y)
    return ice !== null && ice > snow ? ice : snow
  }

  private onRibbon(x: number, z: number, y: number): boolean {
    const ice = this.ribbon.heightAt(x, z, y)
    return ice !== null && ice > this.snow.getHeight(x, z)
  }

  public getNormal(x: number, z: number, target: THREE.Vector3, y: number): THREE.Vector3 {
    return this.onRibbon(x, z, y) ? target.set(0, 1, 0) : this.snow.getNormal(x, z, target)
  }

  public getIce(x: number, z: number, y: number): number {
    return this.onRibbon(x, z, y) ? 1 : this.snow.getIce(x, z)
  }

  public getWetness(x: number, z: number): number {
    return this.snow.getWetness(x, z)
  }

  public getPowder(x: number, z: number): number {
    // Pressed snow is firm enough to ride however deep it was.
    return sampleCourse(3, x, z) * (1 - Math.min(1, this.snow.getPacked(x, z) * 1.5))
  }

  /** The snow alone, ignoring any bridge. */
  public getSnowHeight(x: number, z: number): number {
    return this.snow.getHeight(x, z)
  }
}
