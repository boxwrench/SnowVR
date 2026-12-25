import * as THREE from 'three'
import { TERRAIN_GRAVITY } from '../xr/surfacePhysics'
import { GROW_SECONDS, type PowerId, type SnowShape } from '../snow/snowShape'

/** Puffs of powder, and solid chunks, thrown per second while a shape grows. */
export const PUFF_RATE: Record<PowerId, number> = { raise: 700, push: 800, carve: 420, freeze: 60 }
export const CHUNK_RATE: Record<PowerId, number> = { raise: 36, push: 56, carve: 14, freeze: 0 }

/** Picks where on a growing shape snow is thrown from, and which way. Leaves `origin.y` alone. */
export function throwFrom(
  shape: SnowShape,
  random: () => number,
  origin: THREE.Vector3,
  velocity: THREE.Vector3,
): void {
  const side = random() < 0.5 ? -1 : 1
  const lively = 0.6 + random() * 0.8
  let u = random() * shape.length
  let v = side * shape.width * 0.5
  let forward = 0
  let outward = side * 2.5
  let up = 4
  if (shape.kind === 'push') {
    const t = Math.min(1, shape.age / GROW_SECONDS)
    u = shape.length * t * t * (3 - 2 * t)
    v = (random() - 0.5) * shape.width
    forward = 9
    outward = (v / shape.width) * 7
    up = 3.5
  } else if (shape.kind === 'carve') {
    outward = side * 3
    up = 2.6
  } else if (shape.kind === 'freeze') {
    v = (random() - 0.5) * shape.width
    outward = 0
    up = 1.2
  }
  const sin = Math.sin(shape.heading)
  const cos = Math.cos(shape.heading)
  origin.x = shape.x + sin * u + cos * v
  origin.z = shape.z + cos * u - sin * v
  velocity.set(
    (sin * forward + cos * outward) * lively,
    up * lively,
    (cos * forward - sin * outward) * lively,
  )
}

export interface Chunk {
  position: THREE.Vector3
  velocity: THREE.Vector3
  spin: THREE.Vector3
  rotation: THREE.Euler
  /** Radius in metres; zero when unused. */
  size: number
  landed: boolean
}

const SINK_SPEED = 0.45

/** Lumps of snow that tumble, land and sink in. Allocates only when constructed. */
export class ChunkPool {
  public readonly chunks: Chunk[]
  private next = 0

  public constructor(capacity = 48, private readonly random: () => number = Math.random) {
    this.chunks = Array.from({ length: capacity }, () => ({
      position: new THREE.Vector3(),
      velocity: new THREE.Vector3(),
      spin: new THREE.Vector3(),
      rotation: new THREE.Euler(),
      size: 0,
      landed: false,
    }))
  }

  public emit(origin: THREE.Vector3, velocity: THREE.Vector3): void {
    const chunk = this.chunks[this.next]
    this.next = (this.next + 1) % this.chunks.length
    chunk.position.copy(origin)
    chunk.velocity.copy(velocity)
    chunk.spin.set(this.random() - 0.5, this.random() - 0.5, this.random() - 0.5).multiplyScalar(14)
    chunk.size = 0.12 + this.random() * 0.26
    chunk.landed = false
  }

  public step(dt: number, groundHeight: (x: number, z: number) => number): void {
    for (const chunk of this.chunks) {
      if (chunk.size === 0) continue
      const { position, velocity } = chunk
      if (chunk.landed) {
        position.y -= SINK_SPEED * dt
        if (position.y < groundHeight(position.x, position.z) - chunk.size) chunk.size = 0
        continue
      }
      velocity.y -= TERRAIN_GRAVITY * dt
      position.addScaledVector(velocity, dt)
      chunk.rotation.x += chunk.spin.x * dt
      chunk.rotation.y += chunk.spin.y * dt
      chunk.rotation.z += chunk.spin.z * dt
      const ground = groundHeight(position.x, position.z)
      if (velocity.y < 0 && position.y <= ground) {
        position.y = ground
        chunk.landed = true
      }
    }
  }

  public clear(): void {
    for (const chunk of this.chunks) chunk.size = 0
  }
}
