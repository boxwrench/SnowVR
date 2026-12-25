import * as THREE from 'three'
import { LowPoly } from '../scenery/lowPoly'

const ball = (detail = 1) => new THREE.IcosahedronGeometry(1, detail)

/** A round chick about 0.8 m tall, facing +Z with its feet at the origin. */
export function createPenguinGeometry(): THREE.BufferGeometry {
  const model = new LowPoly()
  const coat = '#2b2f3f'
  model.add(ball(), { color: coat }, [0, 0.33, 0], [0, 0, 0], [0.25, 0.3, 0.23])
  model.add(ball(), { color: '#f6f6f4' }, [0, 0.3, 0.05], [0, 0, 0], [0.205, 0.255, 0.215])
  model.add(ball(), { color: coat }, [0, 0.66, 0], [0, 0, 0], [0.185, 0.175, 0.18])
  model.add(new THREE.ConeGeometry(0.05, 0.13, 5), { color: '#ff9226' }, [0, 0.64, 0.22], [Math.PI / 2, 0, 0])
  // The scarf takes each bird's own colour.
  model.add(new THREE.TorusGeometry(0.165, 0.05, 4, 10), { color: '#ffffff', tint: 1 }, [0, 0.52, 0], [Math.PI / 2, 0, 0])
  model.add(new THREE.BoxGeometry(0.08, 0.24, 0.035), { color: '#ffffff', tint: 1 }, [0.11, 0.42, -0.21], [0.35, 0, 0.2])
  model.add(new THREE.ConeGeometry(0.09, 0.16, 4), { color: coat }, [0, 0.1, -0.23], [-2.1, 0, 0])
  for (const side of [-1, 1]) {
    model.add(ball(0), { color: '#f6f6f4' }, [side * 0.075, 0.68, 0.125], [0, 0, 0], [0.075, 0.085, 0.06])
    model.add(ball(0), { color: '#12131a' }, [side * 0.08, 0.69, 0.18], [0, 0, 0], [0.026, 0.034, 0.02])
    model.add(new THREE.BoxGeometry(0.12, 0.05, 0.2), { color: '#ff9226' }, [side * 0.1, 0.025, 0.09], [0, side * 0.25, 0])
  }
  return model.build()
}

/** One flipper hanging from its shoulder at the origin. */
export function createWingGeometry(): THREE.BufferGeometry {
  return new LowPoly()
    .add(ball(0), { color: '#2b2f3f' }, [0, -0.15, 0], [0, 0, 0], [0.035, 0.18, 0.09])
    .build()
}
