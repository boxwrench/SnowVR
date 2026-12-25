import * as THREE from 'three'

export interface PartLook {
  readonly color: THREE.ColorRepresentation
  /** 1 lets snow settle on faces that point up. */
  readonly snow?: number
  /** 1 shines by its own light, like a lit doorway or thin ice. */
  readonly glow?: number
  /** 1 takes the colour given to each copy instead, for scarves. */
  readonly tint?: number
}

/** Collects simple shapes into one flat-shaded geometry, drawn in a single call. */
export class LowPoly {
  private readonly positions: number[] = []
  private readonly normals: number[] = []
  private readonly colors: number[] = []
  private readonly traits: number[] = []

  public add(
    shape: THREE.BufferGeometry,
    look: PartLook,
    position: readonly [number, number, number] = [0, 0, 0],
    rotation: readonly [number, number, number] = [0, 0, 0],
    scale: readonly [number, number, number] = [1, 1, 1],
  ): this {
    const flat = shape.index ? shape.toNonIndexed() : shape
    flat.applyMatrix4(new THREE.Matrix4().compose(
      new THREE.Vector3(...position),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)),
      new THREE.Vector3(...scale),
    ))
    flat.computeVertexNormals()
    const color = new THREE.Color(look.color)
    const { position: at, normal } = flat.attributes
    for (let i = 0; i < at.count; i += 1) {
      this.positions.push(at.getX(i), at.getY(i), at.getZ(i))
      this.normals.push(normal.getX(i), normal.getY(i), normal.getZ(i))
      this.colors.push(color.r, color.g, color.b)
      this.traits.push(look.snow ?? 0, look.glow ?? 0, look.tint ?? 0)
    }
    if (flat !== shape) flat.dispose()
    shape.dispose()
    return this
  }

  public build(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3))
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3))
    geometry.setAttribute('aColor', new THREE.Float32BufferAttribute(this.colors, 3))
    geometry.setAttribute('aTraits', new THREE.Float32BufferAttribute(this.traits, 3))
    return geometry
  }
}

/** Repeatable random numbers from 0 to 1. */
export function createRandom(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Nudges every corner, moving shared corners together so no gaps open. */
export function roughen(shape: THREE.BufferGeometry, amount: number, seed: number): THREE.BufferGeometry {
  const { position } = shape.attributes
  const moved = new Map<string, readonly [number, number, number]>()
  const random = createRandom(seed)
  for (let i = 0; i < position.count; i += 1) {
    const key = [position.getX(i), position.getY(i), position.getZ(i)].map((v) => v.toFixed(3)).join()
    let offset = moved.get(key)
    if (!offset) {
      offset = [(random() - 0.5) * amount, (random() - 0.5) * amount, (random() - 0.5) * amount]
      moved.set(key, offset)
    }
    position.setXYZ(i, position.getX(i) + offset[0], position.getY(i) + offset[1], position.getZ(i) + offset[2])
  }
  return shape
}
