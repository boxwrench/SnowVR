import * as THREE from 'three'
import { canyonHalfWidth, COURSE, courseHeight } from '../course/courseProfile'
import { TERRAIN_GRAVITY } from '../xr/surfacePhysics'
import { createRandom } from './lowPoly'

/** A rock stuck in a snow wall until a power takes the snow away. For show: nobody collides with it. */
export interface Boulder {
  readonly home: THREE.Vector3
  readonly position: THREE.Vector3
  readonly velocity: THREE.Vector3
  readonly rotation: THREE.Euler
  readonly spin: THREE.Vector3
  readonly size: number
  loose: boolean
  landed: boolean
}

/** Metres of snow that must go before a boulder does. */
const LOOSENED = 1
/** From the riding line, and how far up the wall's face, 0 to 1. The first three are in the way. */
const PLACES = [[-1.7, 0.3], [0.3, 0.62], [1.9, 0.24], [-4.6, 0.66], [4.4, 0.7], [-7, 0.28], [7, 0.36], [-10.5, 0.7], [11, 0.55]] as const

/** The boulders of the course being ridden. */
export function createBoulders(): Boulder[] {
  if (!COURSE.desert) return []
  const random = createRandom(COURSE.scenery.seed)
  return COURSE.walls.flatMap(([near]) => PLACES
    .filter(([x]) => Math.abs(x) < canyonHalfWidth(near) - 1)
    .map(([x, up]) => {
      const z = near - 0.9 + up * 1.8
      const size = 0.75 + random() * 0.55
      const home = new THREE.Vector3(x, courseHeight(x, z) + 0.1, z)
      const side = x < 0 ? -1 : 1
      return {
        home,
        position: home.clone(),
        velocity: new THREE.Vector3(side * (5.5 + random() * 3), 9 + random() * 4, 3 + random() * 5),
        rotation: new THREE.Euler(random() * 6, random() * 6, random() * 6),
        spin: new THREE.Vector3(3 + random() * 5, random() * 4, -side * (3 + random() * 4)),
        size,
        loose: false,
        landed: false,
      }
    }))
}

/** Throws every boulder whose snow has gone, and lets it tumble until it lands. */
export function stepBoulders(boulders: readonly Boulder[], heightAt: (x: number, z: number) => number, dt: number): void {
  for (const boulder of boulders) {
    const { home, position, velocity, rotation, spin, size } = boulder
    if (boulder.landed) continue
    if (!boulder.loose) {
      if (heightAt(home.x, home.z) > home.y - LOOSENED) continue
      boulder.loose = true
    }
    velocity.y -= TERRAIN_GRAVITY * dt
    position.addScaledVector(velocity, dt)
    rotation.x += spin.x * dt
    rotation.y += spin.y * dt
    rotation.z += spin.z * dt
    const rest = heightAt(position.x, position.z) + size * 0.4
    if (velocity.y < 0 && position.y <= rest) {
      position.y = rest
      boulder.landed = true
    }
  }
}
