import * as THREE from 'three'
import type { AnimalKind } from './animals'
import { LowPoly } from './lowPoly'

const ball = (detail = 1) => new THREE.IcosahedronGeometry(1, detail)
const box = () => new THREE.BoxGeometry(1, 1, 1)
const stick = (top: number, bottom: number) => new THREE.CylinderGeometry(top, bottom, 1, 5)

/** Every animal faces +Z with its feet at the origin. */
function reindeer(): THREE.BufferGeometry {
  const model = new LowPoly()
  const coat = '#a8744c'
  const pale = '#eadcc6'
  model.add(ball(), { color: coat }, [0, 1.12, 0], [0, 0, 0], [0.36, 0.4, 0.78])
  model.add(ball(), { color: pale }, [0, 1.16, 0.52], [0, 0, 0], [0.31, 0.38, 0.34])
  model.add(ball(0), { color: pale }, [0, 1.25, -0.76], [0, 0, 0], [0.13, 0.15, 0.13])
  model.add(stick(0.13, 0.2), { color: pale }, [0, 1.48, 0.8], [0.75, 0, 0], [1, 0.72, 1])
  model.add(ball(), { color: coat }, [0, 1.76, 1.12], [0.35, 0, 0], [0.15, 0.17, 0.3])
  model.add(ball(0), { color: '#2b1c16' }, [0, 1.67, 1.4], [0, 0, 0], [0.08, 0.08, 0.08])
  for (const side of [-1, 1]) {
    for (const z of [0.42, -0.46]) model.add(stick(0.07, 0.05), { color: '#7a5238' }, [side * 0.19, 0.44, z], [0, 0, 0], [1, 0.95, 1])
    model.add(ball(0), { color: coat }, [side * 0.2, 1.88, 0.98], [0, 0, side * -0.6], [0.13, 0.05, 0.05])
    // Antlers: a swept beam with three tines.
    model.add(stick(0.022, 0.04), { color: '#cbb496' }, [side * 0.24, 2.18, 0.86], [-0.5, 0, side * -0.55], [1, 0.72, 1])
    model.add(stick(0.018, 0.03), { color: '#cbb496' }, [side * 0.4, 2.56, 0.84], [0.5, 0, side * -0.1], [1, 0.42, 1])
    model.add(stick(0.014, 0.025), { color: '#cbb496' }, [side * 0.27, 2.24, 1.02], [0.9, 0, side * -0.3], [1, 0.34, 1])
    model.add(stick(0.014, 0.025), { color: '#cbb496' }, [side * 0.42, 2.44, 0.98], [0.9, 0, side * -0.2], [1, 0.3, 1])
  }
  return model.build()
}

function hare(): THREE.BufferGeometry {
  const model = new LowPoly()
  const fur = '#dfe3ea'
  model.add(ball(), { color: fur }, [0, 0.27, -0.05], [0.1, 0, 0], [0.18, 0.21, 0.32])
  model.add(ball(), { color: fur }, [0, 0.46, 0.28], [0, 0, 0], [0.13, 0.13, 0.17])
  model.add(ball(0), { color: '#ffffff' }, [0, 0.3, -0.38], [0, 0, 0], [0.09, 0.09, 0.09])
  for (const side of [-1, 1]) {
    model.add(box(), { color: '#b9a9a8' }, [side * 0.06, 0.72, 0.2], [-0.3, 0, side * -0.14], [0.06, 0.36, 0.03])
    model.add(ball(0), { color: '#1c1a20' }, [side * 0.1, 0.5, 0.36], [0, 0, 0], [0.03, 0.03, 0.03])
    model.add(ball(0), { color: fur }, [side * 0.13, 0.12, -0.18], [0, 0, 0], [0.08, 0.12, 0.2])
    model.add(ball(0), { color: fur }, [side * 0.08, 0.1, 0.2], [0, 0, 0], [0.05, 0.11, 0.08])
  }
  return model.build()
}

function goat(): THREE.BufferGeometry {
  const model = new LowPoly()
  const wool = '#eee8dc'
  model.add(ball(), { color: wool }, [0, 0.98, 0], [0, 0, 0], [0.36, 0.42, 0.66])
  model.add(ball(), { color: '#e2dac9' }, [0, 0.74, 0.02], [0, 0, 0], [0.3, 0.3, 0.54])
  model.add(stick(0.15, 0.24), { color: wool }, [0, 1.3, 0.6], [0.6, 0, 0], [1, 0.55, 1])
  model.add(ball(), { color: wool }, [0, 1.55, 0.86], [0.4, 0, 0], [0.14, 0.16, 0.26])
  model.add(new THREE.ConeGeometry(0.08, 0.3, 5), { color: '#d8cfbc' }, [0, 1.28, 0.98], [Math.PI, 0, 0])
  for (const side of [-1, 1]) {
    for (const z of [0.36, -0.4]) model.add(stick(0.09, 0.06), { color: '#cfc6b4' }, [side * 0.18, 0.32, z], [0, 0, 0], [1, 0.7, 1])
    model.add(new THREE.ConeGeometry(0.045, 0.42, 5), { color: '#3b3230' }, [side * 0.08, 1.86, 0.72], [-0.55, 0, side * -0.12])
  }
  return model.build()
}

function seal(): THREE.BufferGeometry {
  const model = new LowPoly()
  const skin = '#8d8f98'
  model.add(ball(2), { color: skin }, [0, 0.36, -0.1], [0.06, 0, 0], [0.46, 0.38, 1.1])
  model.add(ball(), { color: '#c4c3c4' }, [0, 0.27, 0.1], [0, 0, 0], [0.4, 0.3, 0.86])
  model.add(ball(), { color: skin }, [0, 0.66, 0.92], [-0.4, 0, 0], [0.27, 0.28, 0.36])
  model.add(ball(0), { color: '#d6d3d1' }, [0, 0.66, 1.2], [0, 0, 0], [0.16, 0.11, 0.12])
  model.add(ball(0), { color: '#1e1c22' }, [0, 0.72, 1.31], [0, 0, 0], [0.05, 0.04, 0.04])
  for (const side of [-1, 1]) {
    model.add(ball(0), { color: '#1e1c22' }, [side * 0.16, 0.78, 1.12], [0, 0, 0], [0.045, 0.045, 0.045])
    model.add(ball(0), { color: '#74767f' }, [side * 0.5, 0.14, 0.42], [0, side * 0.5, side * -0.3], [0.3, 0.05, 0.16])
    model.add(ball(0), { color: '#74767f' }, [side * 0.18, 0.2, -1.22], [0, side * -0.4, 0], [0.13, 0.05, 0.3])
  }
  return model.build()
}

function eagle(): THREE.BufferGeometry {
  const model = new LowPoly()
  const feather = '#4a3022'
  model.add(ball(), { color: feather }, [0, 0, 0], [0, 0, 0], [0.24, 0.22, 0.72])
  model.add(ball(), { color: '#f4f1ea' }, [0, 0.08, 0.74], [0, 0, 0], [0.16, 0.16, 0.24])
  model.add(new THREE.ConeGeometry(0.07, 0.24, 5), { color: '#f0a92e' }, [0, 0.04, 1.02], [Math.PI / 2, 0, 0])
  model.add(box(), { color: '#f4f1ea' }, [0, 0.02, -0.88], [0, 0, 0], [0.5, 0.05, 0.48])
  for (const side of [-1, 1]) {
    model.add(box(), { color: feather }, [side * 0.75, 0.12, 0.08], [0, side * -0.08, side * 0.14], [1.2, 0.07, 0.62])
    model.add(box(), { color: '#38241a' }, [side * 1.78, 0.24, -0.04], [0, side * 0.2, side * 0.06], [1, 0.05, 0.46])
  }
  return model.build()
}

const BUILDERS: Record<AnimalKind, () => THREE.BufferGeometry> = { reindeer, hare, goat, seal, eagle }

export function createAnimalGeometry(kind: AnimalKind): THREE.BufferGeometry {
  return BUILDERS[kind]()
}
