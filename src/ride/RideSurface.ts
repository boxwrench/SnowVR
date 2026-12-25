import type * as THREE from 'three'
import { sampleCourse } from '../course/courseMap'
import type { RideableDeformationField } from '../snow/RideableDeformationField'
import type { Ground } from './riderMotion'

/** Presents the snow, as the mountain shaped it and as powers changed it, to the rider. */
export class RideSurface implements Ground {
  public constructor(private readonly snow: RideableDeformationField) {}

  public readonly getHeight = (x: number, z: number): number => this.snow.getHeight(x, z)

  public getNormal(x: number, z: number, target: THREE.Vector3): THREE.Vector3 {
    return this.snow.getNormal(x, z, target)
  }

  public getIce(x: number, z: number): number {
    return this.snow.getIce(x, z)
  }

  public getWetness(x: number, z: number): number {
    return this.snow.getWetness(x, z)
  }

  public getPowder(x: number, z: number): number {
    return sampleCourse(3, x, z)
  }
}
