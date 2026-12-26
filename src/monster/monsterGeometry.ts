import * as THREE from 'three'
import { LowPoly, roughen } from '../scenery/lowPoly'

/** Everything faces +Z, stands on y = 0, and is about 9 m tall and 11 m wide. */
const SNOW = '#e6ebf8'
const SHADED = '#c3c9ea'
const ICE = '#35c6ea'
/** The hinge of the jaw, and the middle between the eyes. */
export const JAW_HINGE = [0, 2.7, 1] as const
export const EYES = { x: 1.75, y: 5.15, z: 3.62 } as const
export const BROW = { x: 1.85, y: 6.25, z: 3.75 } as const

const lump = (radius: number, rough: number, seed: number, detail = 1) => roughen(new THREE.IcosahedronGeometry(radius, detail), rough, seed)

/** The great head: heaped snow, with a crown of ice and a sulky upper lip. */
export function createHead(): THREE.BufferGeometry {
  const model = new LowPoly()
    .add(lump(4, 0.7, 201, 2), { color: SNOW, snow: 0.5, glow: 0.16 }, [0, 4.4, 0], [0, 0, 0], [1.12, 1, 0.9])
    // Cheeks, a muzzle, and shoulders that run off into the wave.
    .add(lump(2, 0.45, 202), { color: SNOW, snow: 0.5, glow: 0.16 }, [-2.7, 3.7, 2], [0.3, 0, 0])
    .add(lump(2, 0.45, 203), { color: SNOW, snow: 0.5, glow: 0.16 }, [2.7, 3.7, 2], [0, 0.6, 0])
    .add(lump(1.9, 0.35, 204), { color: SNOW, snow: 0.5, glow: 0.16 }, [0, 3.75, 3], [0, 0, 0], [1.35, 0.62, 0.95])
    .add(lump(2.8, 0.7, 205), { color: SHADED, snow: 0.6 }, [-4.8, 1.6, -0.6], [0, 0.4, 0], [1, 0.85, 1])
    .add(lump(2.8, 0.7, 206), { color: SHADED, snow: 0.6 }, [4.8, 1.6, -0.6], [0, 1.4, 0], [1, 0.85, 1])
    // The dark of the mouth, and of the eye sockets.
    .add(new THREE.SphereGeometry(1, 10, 6), { color: '#241a5c' }, [0, 2.55, 2.5], [0, 0, 0], [2.2, 1.05, 1.5])
    .add(new THREE.SphereGeometry(1, 9, 6), { color: '#5a57b0' }, [-EYES.x, EYES.y, 3.1], [0, -0.2, 0.18], [1.3, 0.86, 0.62])
    .add(new THREE.SphereGeometry(1, 9, 6), { color: '#5a57b0' }, [EYES.x, EYES.y, 3.1], [0, 0.2, -0.18], [1.3, 0.86, 0.62])
    .add(lump(0.55, 0.16, 207), { color: '#b9a6ee' }, [0, 4.6, 4.55], [0, 0, 0], [1.3, 0.8, 0.8])
  // A ring of tufts, so the outline is powder and not a ball.
  for (let i = 0; i < 9; i += 1) {
    const angle = Math.PI * (0.06 + (i / 8) * 0.88)
    model.add(lump(1.05 + (i % 3) * 0.3, 0.35, 220 + i, 0), { color: i % 2 ? SNOW : SHADED, snow: 0.7 },
      [Math.cos(angle) * 4.5, 4.4 + Math.sin(angle) * 3.7, 0.3 - (i % 2) * 0.8], [i, i * 2, 0])
  }
  const crown = [[-3.4, 7, 2.6, 0.55], [-1.9, 8.1, 3.4, 0.3], [0, 8.5, 4.4, 0], [1.9, 8.1, 3.1, -0.3], [3.4, 7, 2.8, -0.55]] as const
  crown.forEach(([x, y, height, lean], i) => {
    model.add(roughen(new THREE.ConeGeometry(0.62, height, 5), 0.14, 240 + i), { color: ICE, glow: 0.35 }, [x, y + height * 0.34, -0.3], [0.1, i, lean])
    model.add(new THREE.ConeGeometry(0.36, height * 0.55, 5), { color: '#7de4f7', glow: 0.35 }, [x + 0.62, y + height * 0.1, 0.25], [0.2, i, lean - 0.35])
  })
  for (const [x, size] of [[-1.5, 1], [-0.55, 0.65], [0.55, 0.65], [1.5, 1]] as const) {
    model.add(new THREE.ConeGeometry(0.26 * size + 0.06, 0.95 * size, 5), { color: '#a9f0fb', glow: 0.3 }, [x, 2.95 - size * 0.25, 3.95 - Math.abs(x) * 0.25], [Math.PI, 0, 0])
  }
  return model.build()
}

/** Hung from its hinge, so it can drop open for a roar. */
export function createJaw(): THREE.BufferGeometry {
  const [, y, z] = JAW_HINGE
  const model = new LowPoly()
    .add(lump(1.9, 0.35, 260), { color: SNOW, snow: 0.3, glow: 0.16 }, [0, 1.5 - y, 2.4 - z], [0, 0, 0], [1.35, 0.5, 0.95])
    .add(lump(1.1, 0.4, 261), { color: SHADED, snow: 0.3 }, [0, 0.85 - y, 3 - z], [0, 0, 0], [1.3, 0.7, 0.8])
  for (const x of [-1.05, 1.05]) {
    model.add(new THREE.ConeGeometry(0.28, 0.9, 5), { color: '#a9f0fb', glow: 0.3 }, [x, 2.45 - y, 3.65 - z])
  }
  return model.build()
}

/** One glowing eye. */
export function createEye(): THREE.BufferGeometry {
  return new LowPoly()
    .add(new THREE.SphereGeometry(1, 10, 7), { color: '#19c8ff', glow: 1 }, [0, 0, 0], [0, 0, 0], [0.98, 0.62, 0.3])
    .add(new THREE.SphereGeometry(1, 8, 6), { color: '#e2fbff', glow: 1 }, [0, 0, 0.2], [0, 0, 0], [0.5, 0.42, 0.2])
    .build()
}

/** One heavy brow. It says everything about its mood. */
export function createBrow(): THREE.BufferGeometry {
  return new LowPoly()
    .add(lump(1, 0.22, 280), { color: SNOW, snow: 0.6, glow: 0.2 }, [0, 0, 0], [0, 0, 0], [1.75, 0.55, 0.75])
    .add(lump(0.6, 0.18, 281, 0), { color: SHADED, snow: 0.6 }, [1.2, 0.18, 0])
    .build()
}

/** Tumbling snow, for the wave. A few of them carry a shard of ice. */
export function createTumble(): THREE.BufferGeometry {
  return new LowPoly()
    .add(lump(1, 0.42, 290), { color: SNOW, snow: 0.35 })
    .add(lump(0.55, 0.2, 291, 0), { color: SHADED, snow: 0.3 }, [0.75, 0.3, 0.3])
    .build()
}
