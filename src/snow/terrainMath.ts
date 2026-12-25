/** Size of the detailed snow window that travels with the rider. */
export const TERRAIN_SIZE = 120
export const TERRAIN_HALF_SIZE = TERRAIN_SIZE / 2
export const TERRAIN_SEGMENTS = 256

function smooth(t: number): number {
  return t * t * (3 - 2 * t)
}

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

/** Unit directions spread evenly over a sphere; looked up instead of computed. */
const GRADIENT_COUNT = 1024
const GRADIENTS = new Float64Array(GRADIENT_COUNT * 3)
for (let i = 0; i < GRADIENT_COUNT; i += 1) {
  const y = 1 - (2 * i + 1) / GRADIENT_COUNT
  const radius = Math.sqrt(1 - y * y)
  const turn = i * Math.PI * (3 - Math.sqrt(5))
  GRADIENTS[i * 3] = Math.cos(turn) * radius
  GRADIENTS[i * 3 + 1] = y
  GRADIENTS[i * 3 + 2] = Math.sin(turn) * radius
}

function gradientDot(
  ix: number,
  iy: number,
  iz: number,
  fx: number,
  fy: number,
  fz: number,
): number {
  const at = gradientAt(ix, iy, iz)
  return GRADIENTS[at] * fx + GRADIENTS[at + 1] * fy + GRADIENTS[at + 2] * fz
}

export function gradientNoise3D(x: number, y: number, z: number): number {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const iz = Math.floor(z)
  const fx = x - ix
  const fy = y - iy
  const fz = z - iz
  const ux = smooth(fx)
  const uy = smooth(fy)
  const uz = smooth(fz)

  const near = mix(
    mix(gradientDot(ix, iy, iz, fx, fy, fz), gradientDot(ix + 1, iy, iz, fx - 1, fy, fz), ux),
    mix(
      gradientDot(ix, iy + 1, iz, fx, fy - 1, fz),
      gradientDot(ix + 1, iy + 1, iz, fx - 1, fy - 1, fz),
      ux,
    ),
    uy,
  )
  const far = mix(
    mix(
      gradientDot(ix, iy, iz + 1, fx, fy, fz - 1),
      gradientDot(ix + 1, iy, iz + 1, fx - 1, fy, fz - 1),
      ux,
    ),
    mix(
      gradientDot(ix, iy + 1, iz + 1, fx, fy - 1, fz - 1),
      gradientDot(ix + 1, iy + 1, iz + 1, fx - 1, fy - 1, fz - 1),
      ux,
    ),
    uy,
  )
  return mix(near, far, uz)
}

/** Where a corner's direction starts in `GRADIENTS`. */
function gradientAt(ix: number, iy: number, iz: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(iz, 1440662683)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h ^= h >>> 16
  return (h & (GRADIENT_COUNT - 1)) * 3
}

/**
 * `gradientNoise3D` at one fixed y, to the last digit. It remembers the cell it
 * was last in, so walking along in small steps costs far less.
 */
export function createNoiseLayer(y: number): (x: number, z: number) => number {
  const iy = Math.floor(y)
  const fy = y - iy
  const uy = smooth(fy)
  let cellX = NaN
  let cellZ = NaN
  let a = 0, b = 0, c = 0, d = 0, e = 0, f = 0, g = 0, h = 0
  const dot = (at: number, dx: number, dy: number, dz: number) =>
    GRADIENTS[at] * dx + GRADIENTS[at + 1] * dy + GRADIENTS[at + 2] * dz
  return (x, z) => {
    const ix = Math.floor(x)
    const iz = Math.floor(z)
    if (ix !== cellX || iz !== cellZ) {
      cellX = ix
      cellZ = iz
      a = gradientAt(ix, iy, iz)
      b = gradientAt(ix + 1, iy, iz)
      c = gradientAt(ix, iy + 1, iz)
      d = gradientAt(ix + 1, iy + 1, iz)
      e = gradientAt(ix, iy, iz + 1)
      f = gradientAt(ix + 1, iy, iz + 1)
      g = gradientAt(ix, iy + 1, iz + 1)
      h = gradientAt(ix + 1, iy + 1, iz + 1)
    }
    const fx = x - ix
    const fz = z - iz
    const ux = smooth(fx)
    const near = mix(
      mix(dot(a, fx, fy, fz), dot(b, fx - 1, fy, fz), ux),
      mix(dot(c, fx, fy - 1, fz), dot(d, fx - 1, fy - 1, fz), ux),
      uy,
    )
    const far = mix(
      mix(dot(e, fx, fy, fz - 1), dot(f, fx - 1, fy, fz - 1), ux),
      mix(dot(g, fx, fy - 1, fz - 1), dot(h, fx - 1, fy - 1, fz - 1), ux),
      uy,
    )
    return mix(near, far, smooth(fz))
  }
}
