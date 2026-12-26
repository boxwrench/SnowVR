import * as THREE from 'three'
import { ARCH_SPAN, FLAG_GAP, type SceneryKind } from './sceneryLayout'
import { LowPoly, roughen } from './lowPoly'

export const SCENERY_KINDS: readonly SceneryKind[] = ['pine', 'rock', 'mesa', 'serac', 'hoodoo', 'arch', 'igloo', 'flag', 'lantern']

const BUNTING = ['#ff7a3d', '#ffc83d', '#f0468a', '#8f5bd6', '#4fbf6b']

function pine(): THREE.BufferGeometry {
  const model = new LowPoly()
  model.add(new THREE.CylinderGeometry(0.16, 0.26, 1.4, 6), { color: '#5a3a28' }, [0, 0.5, 0])
  const tiers = [[1.55, 1.9, 0.75], [1.2, 1.7, 1.95], [0.82, 1.6, 3.05], [0.45, 1.2, 4.1]] as const
  tiers.forEach(([radius, height, y], i) => {
    const middle = y + height / 2
    model.add(roughen(new THREE.ConeGeometry(radius, height, 8), 0.22, 40 + i), { color: i % 2 ? '#2c5138' : '#234531' }, [0, middle, 0], [0, i * 0.7, 0])
    // A heavy cap of snow, ending in uneven lobes short of the branch tips.
    model.add(roughen(new THREE.ConeGeometry(radius * 0.86, height * 0.84, 8, 1, true), 0.24, 60 + i), { color: '#eef3fa' }, [0, middle + height * 0.13, 0], [0, i * 0.7 + 0.35, 0])
  })
  return model.build()
}

function rock(): THREE.BufferGeometry {
  return new LowPoly()
    .add(roughen(new THREE.BoxGeometry(1, 1.15, 1), 0.26, 3), { color: '#7d7068', snow: 1 }, [0, 0.25, 0])
    .add(roughen(new THREE.BoxGeometry(0.72, 0.8, 0.66), 0.22, 8), { color: '#8f8074', snow: 1 }, [0.34, 0.02, 0.3], [0, 0.5, 0.06])
    .add(roughen(new THREE.BoxGeometry(0.6, 0.7, 0.6), 0.2, 15), { color: '#6b625f', snow: 1 }, [-0.36, -0.02, 0.26], [0, 0.9, -0.05])
    // Snow lies thick on top and overhangs the edge a little.
    .add(roughen(new THREE.BoxGeometry(1.03, 0.16, 1.03, 2, 1, 2), 0.12, 21), { color: '#eef3fa' }, [0, 0.86, 0])
    .build()
}

/** Sandstone in stripes, each layer a little in or out of line with the last. */
const STRIPES = ['#9561ab', '#c8562c', '#e8893c', '#a8443a', '#f0a75a', '#a468b4']

function mesa(): THREE.BufferGeometry {
  const model = new LowPoly()
  const layers = [[1.04, 0.3], [0.94, 0.22], [1.02, 0.3], [0.9, 0.16], [0.98, 0.26]] as const
  let y = -0.36
  layers.forEach(([width, height], i) => {
    model.add(roughen(new THREE.BoxGeometry(width, height + 0.03, width * 0.96), 0.1, 70 + i), { color: STRIPES[i], snow: 0.7 }, [0, y + height / 2, 0], [0, i * 0.11, 0])
    y += height
  })
  return model
    .add(roughen(new THREE.BoxGeometry(0.66, 0.42, 0.6), 0.16, 81), { color: STRIPES[2], snow: 1 }, [0.36, 0.02, 0.32], [0, 0.5, 0.06])
    .add(roughen(new THREE.BoxGeometry(0.58, 0.46, 0.56), 0.16, 82), { color: STRIPES[5], snow: 1 }, [-0.38, 0.02, 0.28], [0, 0.9, -0.05])
    .add(roughen(new THREE.BoxGeometry(1.01, 0.14, 1.01, 2, 1, 2), 0.1, 83), { color: '#eef3fa' }, [0, y + 0.03, 0])
    .build()
}

/** A block broken off a glacier, with crystals grown out of its shoulders. */
function serac(): THREE.BufferGeometry {
  return new LowPoly()
    .add(roughen(new THREE.CylinderGeometry(0.46, 0.66, 1.25, 6), 0.2, 121), { color: '#2fa8c4', snow: 0.9, glow: 0.16 }, [0, 0.24, 0])
    .add(roughen(new THREE.ConeGeometry(0.24, 1.35, 5), 0.07, 122), { color: '#5fe0e2', glow: 0.3 }, [0.44, 0.42, 0.3], [0.22, 0.4, -0.3])
    .add(roughen(new THREE.ConeGeometry(0.19, 0.95, 5), 0.06, 123), { color: '#7a8cf0', glow: 0.26 }, [-0.45, 0.28, 0.26], [0.2, 0.9, 0.36])
    .add(roughen(new THREE.CylinderGeometry(0.44, 0.52, 0.14, 6), 0.08, 124), { color: '#eef3fa' }, [0, 0.88, 0])
    .build()
}

/** Loose in a wall of snow: warm stone, to stand out against the blue. */
export function createBoulderGeometry(): THREE.BufferGeometry {
  return new LowPoly()
    .add(roughen(new THREE.IcosahedronGeometry(1, 1), 0.34, 101), { color: '#d9702f' })
    .add(roughen(new THREE.IcosahedronGeometry(0.62, 0), 0.2, 102), { color: '#9a5aa6' }, [0.5, 0.2, 0.42])
    .build()
}

/** A great boulder that has balanced on its pillar for longer than anyone remembers. */
function hoodoo(): THREE.BufferGeometry {
  const model = new LowPoly()
  const layers = [[1.75, 1.3], [1.4, 0.9], [1.5, 0.8], [1.12, 1], [0.86, 0.7]] as const
  let y = -0.5
  layers.forEach(([radius, height], i) => {
    model.add(roughen(new THREE.CylinderGeometry(radius * 0.93, radius, height + 0.08, 7), 0.22, 90 + i), { color: STRIPES[(i + 1) % 6], snow: 0.8 }, [0, y + height / 2, 0], [0, i * 0.5, 0])
    y += height
  })
  return model
    .add(roughen(new THREE.IcosahedronGeometry(1.9, 1), 0.5, 97), { color: '#8a5a92', snow: 0.5 }, [0.12, y + 1.25, 0], [0.2, 0.4, 0.16], [1.12, 0.84, 1])
    .add(roughen(new THREE.SphereGeometry(1.5, 8, 3, 0, Math.PI * 2, 0, 0.95), 0.16, 98), { color: '#eef3fa' }, [0.1, y + 1.48, 0], [0, 0, -0.12], [1.15, 0.9, 1.05])
    .build()
}

function arch(): THREE.BufferGeometry {
  const model = new LowPoly()
  const ring = roughen(new THREE.TorusGeometry(ARCH_SPAN, 1.45, 6, 13, Math.PI), 1.1, 5)
  model.add(ring, { color: '#2fa9bd', snow: 0.9, glow: 0.22 }, [0, -0.6, 0], [0, 0, 0], [1, 1.02, 1.25])
  for (const side of [-1, 1]) {
    for (const [offset, height, lean] of [[0.2, 6, 0.1], [2.1, 3.8, 0.32], [-1.5, 2.6, -0.25]] as const) {
      model.add(roughen(new THREE.ConeGeometry(1.15, height, 5), 0.4, Math.round(height * 10)),
        { color: '#3fbccb', snow: 0.4, glow: 0.25 },
        [side * (ARCH_SPAN + offset), height / 2 - 0.8, offset * 0.6], [0, offset, -side * lean])
    }
  }
  return model.build()
}

function igloo(): THREE.BufferGeometry {
  const model = new LowPoly()
  const blocks = ['#eef2f8', '#dfe7f2', '#e7edf6']
  const rows = 5
  for (let row = 0; row < rows; row += 1) {
    const columns = 14 - row * 2
    for (let column = 0; column < columns; column += 1) {
      const start = ((column + (row % 2) * 0.5) / columns) * Math.PI * 2
      // Each block is its own slightly inset patch, so the courses show.
      model.add(
        new THREE.SphereGeometry(3, 1, 1, start + 0.02, (Math.PI * 2) / columns - 0.04,
          (Math.PI / 2) * (1 - (row + 0.94) / rows), (Math.PI / 2 / rows) * 0.9),
        { color: blocks[(column * 7 + row * 3) % 3] }, [0, -0.2, 0], [0, 0, 0], [1, 0.95, 1],
      )
    }
  }
  model.add(new THREE.SphereGeometry(2.93, 14, 5, 0, Math.PI * 2, 0, Math.PI / 2), { color: '#a9bfe0' }, [0, -0.2, 0], [0, 0, 0], [1, 0.95, 1])
  // Entrance tunnel, glowing from inside. The door faces +Z.
  model.add(new THREE.CylinderGeometry(1.25, 1.25, 1.7, 10, 1, true, Math.PI / 2, Math.PI), { color: '#e4ebf5' }, [0, -0.1, 3.1], [Math.PI / 2, 0, 0])
  model.add(new THREE.TorusGeometry(1.2, 0.2, 5, 10, Math.PI), { color: '#f3f6fb' }, [0, -0.1, 3.95])
  model.add(new THREE.CircleGeometry(1.15, 10, 0, Math.PI), { color: '#ff9a2e', glow: 1 }, [0, -0.1, 3.8])
  return model.build()
}

function flag(): THREE.BufferGeometry {
  const model = new LowPoly()
  const fall = -0.12 * FLAG_GAP
  for (const [z, y] of [[0, 0], [FLAG_GAP, fall]] as const) {
    model.add(new THREE.CylinderGeometry(0.11, 0.14, 4.6, 6), { color: '#6b452d' }, [0, y + 1.5, z])
    model.add(new THREE.SphereGeometry(0.18, 6, 4), { color: '#eef3fa' }, [0, y + 3.85, z])
  }
  const count = 11
  for (let i = 0; i < count; i += 1) {
    const u = (i + 0.5) / count
    const y = 3.6 + fall * u - Math.sin(u * Math.PI) * 0.75
    const pennant = new THREE.BufferGeometry()
    // Drawn on both sides, since the material only shows front faces.
    pennant.setAttribute('position', new THREE.Float32BufferAttribute([
      0, 0, -0.32, 0, 0, 0.32, 0.05, -0.72, 0,
      0, 0, 0.32, 0, 0, -0.32, 0.05, -0.72, 0,
    ], 3))
    model.add(pennant, { color: BUNTING[i % BUNTING.length], glow: 0.12 }, [0, y, u * FLAG_GAP])
    model.add(new THREE.BoxGeometry(0.03, 0.03, FLAG_GAP / count + 0.05), { color: '#4a3a30' }, [0, y, u * FLAG_GAP])
  }
  return model.build()
}

/** A warm light on a crooked post, leaning toward the run. */
function lantern(): THREE.BufferGeometry {
  const model = new LowPoly()
  model.add(new THREE.CylinderGeometry(0.09, 0.13, 3.6, 6), { color: '#5a3a28' }, [0, 1.4, 0], [0, 0, 0.04])
  model.add(new THREE.BoxGeometry(0.95, 0.1, 0.1), { color: '#5a3a28', snow: 1 }, [-0.4, 3.05, 0], [0, 0, 0.1])
  model.add(new THREE.CylinderGeometry(0.2, 0.17, 0.44, 6), { color: '#ffb23e', glow: 1 }, [-0.78, 2.6, 0])
  model.add(new THREE.ConeGeometry(0.31, 0.24, 6), { color: '#3a2a5e', snow: 1 }, [-0.78, 2.93, 0])
  model.add(new THREE.CylinderGeometry(0.2, 0.2, 0.07, 6), { color: '#3a2a5e' }, [-0.78, 2.35, 0])
  return model.build()
}

const BUILDERS: Record<SceneryKind, () => THREE.BufferGeometry> = { pine, rock, mesa, serac, hoodoo, arch, igloo, flag, lantern }

export function createSceneryGeometry(kind: SceneryKind): THREE.BufferGeometry {
  return BUILDERS[kind]()
}
