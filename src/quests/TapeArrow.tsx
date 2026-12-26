import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import type { GameWorld } from '../game/gameWorld'
import { LowPoly } from '../scenery/lowPoly'
import { createPropMaterial } from '../scenery/propMaterial'
import { installTestHook } from '../ui/testHook'
import { createPointer, stepPointer } from './tapePointer'

/** Metres over the board: clear of the rider's head, below the words that pop up. */
const ABOVE = 2.7
/** Leans its face back toward whoever is watching from behind and above. */
const LEAN = 0.6
const SIZE = 0.62

/** A flat arrow, its tip at `tip` and its corners at `back`, lying down and pointing along +Z. */
function plate(half: number, back: number, tip: number, thick: number): THREE.BufferGeometry {
  const shape = new THREE.Shape([new THREE.Vector2(-half, -back), new THREE.Vector2(0, -tip), new THREE.Vector2(half, -back)])
  return new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false }).rotateX(-Math.PI / 2)
}

/** Kevin's own invention: a cassette with an arrowhead. Face up, pointing along +Z. */
function createArrow(): THREE.BufferGeometry {
  const model = new LowPoly()
  model.add(plate(1.08, 0.28, 1.45, 0.26), { color: '#1746c9', glow: 0.35 }, [0, -0.16, 0])
  model.add(plate(0.84, 0.36, 1.24, 0.1), { color: '#ffd21f', glow: 0.75 }, [0, 0.08, 0])
  model.add(new THREE.BoxGeometry(1.24, 0.24, 1.15), { color: '#1746c9', glow: 0.35 }, [0, 0, -0.32])
  model.add(new THREE.BoxGeometry(1.06, 0.08, 0.96), { color: '#ffd21f', glow: 0.75 }, [0, 0.13, -0.32])
  model.add(new THREE.BoxGeometry(1.06, 0.03, 0.16), { color: '#e8291c', glow: 0.6 }, [0, 0.18, -0.66])
  model.add(new THREE.BoxGeometry(0.8, 0.03, 0.42), { color: '#1b2238' }, [0, 0.18, -0.28])
  for (const side of [-1, 1]) {
    model.add(new THREE.CylinderGeometry(0.14, 0.14, 0.04, 8), { color: '#ffffff', glow: 0.6 }, [side * 0.23, 0.2, -0.28])
  }
  return model.build()
}

/** Floats over a rider who can find tapes, out in the world and not fixed to the view. */
export function TapeArrow({ world, finder }: { readonly world: GameWorld; readonly finder: boolean }) {
  const { rider, quests } = world
  const pointer = useMemo(createPointer, [])
  const mesh = useMemo(() => {
    const arrow = new THREE.InstancedMesh(createArrow(), createPropMaterial(), 1)
    arrow.frustumCulled = false
    arrow.visible = false
    return arrow
  }, [])
  const scratch = useMemo(() => ({
    object: new THREE.Object3D(), up: new THREE.Vector3(0, 1, 0), right: new THREE.Vector3(), turn: new THREE.Quaternion(), clock: 0, facing: 0,
  }), [])

  useEffect(() => () => {
    mesh.geometry.dispose()
    ;(mesh.material as THREE.Material).dispose()
    mesh.dispose()
  }, [mesh])

  useEffect(() => installTestHook({ pointer: () => ({ ...pointer }) }), [pointer])

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05)
    stepPointer(pointer, rider, quests, finder, dt)
    mesh.visible = pointer.size > 0
    if (!mesh.visible) return
    const { object, up, right, turn } = scratch
    // Bobs, and faster as the tape gets close.
    scratch.clock += dt * (2.2 + pointer.near * 9)
    const off = rider.heading - scratch.facing
    scratch.facing += Math.atan2(Math.sin(off), Math.cos(off)) * (1 - Math.exp(-3 * dt))
    const beat = Math.sin(scratch.clock)
    object.position.copy(rider.position)
    object.position.y += ABOVE + beat * 0.07
    // Straight toward the tape, then tipped as one so its face can be read from behind.
    right.set(-Math.cos(scratch.facing), 0, Math.sin(scratch.facing))
    object.quaternion.setFromAxisAngle(up, pointer.yaw)
    object.quaternion.premultiply(turn.setFromAxisAngle(right, LEAN))
    object.scale.setScalar(SIZE * pointer.size * (1 + Math.max(0, beat) * pointer.near * 0.25))
    object.updateMatrix()
    mesh.setMatrixAt(0, object.matrix)
    mesh.instanceMatrix.needsUpdate = true
  })

  return <primitive object={mesh} />
}
