import * as THREE from 'three'

const SIZE = 128

/** Smooth noise that repeats every `cells` across the picture, 0 to 1. */
function wrapped(x: number, y: number, cells: number, values: Float32Array): number {
  const at = (cx: number, cy: number) => values[(cy % cells) * cells + (cx % cells)]
  const u = (x / SIZE) * cells
  const v = (y / SIZE) * cells
  const cx = Math.floor(u)
  const cy = Math.floor(v)
  const smooth = (t: number) => t * t * (3 - 2 * t)
  const fx = smooth(u - cx)
  const fy = smooth(v - cy)
  const top = at(cx, cy) * (1 - fx) + at(cx + 1, cy) * fx
  const bottom = at(cx, cy + 1) * (1 - fx) + at(cx + 1, cy + 1) * fx
  return top * (1 - fy) + bottom * fy
}

/** Round, heaped lumps, for puffs of powder to wear. Tiles without a seam. */
export function createPuffNoise(random: () => number = Math.random): THREE.DataTexture {
  const octaves = [4, 8, 16, 32].map((cells) => ({ cells, values: Float32Array.from({ length: cells * cells }, random) }))
  const data = new Uint8Array(SIZE * SIZE * 4)
  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      let sum = 0
      let weight = 0.5
      for (const { cells, values } of octaves) {
        // Folded, so lumps are round on top with creases between them.
        sum += (1 - Math.abs(wrapped(x, y, cells, values) * 2 - 1)) * weight
        weight /= 2
      }
      data.fill(Math.round(Math.min(1, sum / 0.9375) * 255), (y * SIZE + x) * 4, (y * SIZE + x) * 4 + 4)
    }
  }
  const texture = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}
