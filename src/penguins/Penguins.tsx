import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { GameWorld } from '../game/gameWorld'
import { createPropMaterial } from '../scenery/propMaterial'
import { installTestHook } from '../ui/testHook'
import { resetFlock, stepFlock } from './flock'
import { createPenguinGeometry, createWingGeometry } from './penguinGeometry'

const SCARVES = ['#e8403a', '#ffb92e', '#3a86ff', '#35b56a', '#9b5de5', '#ff7ab8']
/** Further than the rider can go in one frame: they were moved there. */
const MOVED = 6

/** Stranded penguins, the line that follows the rider, and the welcoming crowd. */
export function Penguins({ world }: { readonly world: GameWorld }) {
  const { flock, trail, rider, surface } = world
  const lastPosition = useRef(new THREE.Vector3().copy(rider.position))
  const { group, bodies, wings, material } = useMemo(() => {
    const count = flock.birds.length
    const material = createPropMaterial(true)
    const tints = new Float32Array(count * 3)
    flock.birds.forEach((_, i) => new THREE.Color(SCARVES[i % SCARVES.length]).toArray(tints, i * 3))
    const body = createPenguinGeometry()
    body.setAttribute('aTint', new THREE.InstancedBufferAttribute(tints, 3))
    const wing = createWingGeometry()
    wing.setAttribute('aTint', new THREE.InstancedBufferAttribute(new Float32Array(count * 6), 3))
    const bodies = new THREE.InstancedMesh(body, material, count)
    const wings = new THREE.InstancedMesh(wing, material, count * 2)
    bodies.frustumCulled = false
    wings.frustumCulled = false
    const group = new THREE.Group()
    group.add(bodies, wings)
    return { group, bodies, wings, material }
  }, [flock])
  const scratch = useMemo(() => ({ body: new THREE.Object3D(), wing: new THREE.Object3D(), matrix: new THREE.Matrix4() }), [])

  useEffect(() => () => {
    material.dispose()
    for (const mesh of [bodies, wings]) {
      mesh.geometry.dispose()
      mesh.dispose()
    }
  }, [bodies, material, wings])

  useEffect(() => installTestHook({ followers: () => flock.following }), [flock])

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05)
    const { position } = rider
    if (rider.event === 'fall' || rider.event === 'respawn') {
      trail.rewindTo(rider.checkpoint)
    } else if (position.distanceTo(lastPosition.current) > MOVED) {
      trail.clear()
      if (position.z < 10) resetFlock(flock, surface.getStandingHeight)
    }
    lastPosition.current.copy(position)
    if (rider.fallen === 0) trail.record(rider)
    stepFlock(flock, rider, trail, dt, surface.getStandingHeight)

    const { body, wing, matrix } = scratch
    flock.birds.forEach((bird, i) => {
      // A little squash at the bottom of each hop.
      const squash = bird.hop > 0 && bird.hop < 0.08 ? 1 - (0.08 - bird.hop) * 1.8 : 1
      const breathing = 1 + Math.sin(bird.clock * 2.4) * 0.015
      body.position.copy(bird.position)
      body.position.y += bird.hop + bird.lie * 0.24
      body.rotation.set(bird.lie * 1.32 + bird.pitch, bird.heading, Math.sin(bird.clock * 3) * 0.05 * (1 - bird.lie), 'YXZ')
      body.scale.set(2 - squash, squash * breathing, 2 - squash)
      body.updateMatrix()
      bodies.setMatrixAt(i, body.matrix)

      const excited = bird.cheer > 0 || bird.mood === 'cheering' || bird.mood === 'joining'
      const waving = bird.mood === 'waiting' && Math.sin(bird.clock * 0.7) > 0.2
      for (const side of [-1, 1]) {
        const raised = excited ? 2.3 + Math.sin(bird.clock * 14) * 0.45
          : waving && side === 1 ? 2.2 + Math.sin(bird.clock * 9) * 0.4
            : 0.3 + bird.lie * 0.9 + Math.sin(bird.clock * 6 + side) * 0.08
        wing.position.set(side * 0.23, 0.48, 0)
        wing.rotation.set(0, 0, side * raised)
        wing.updateMatrix()
        wings.setMatrixAt(i * 2 + (side + 1) / 2, matrix.multiplyMatrices(body.matrix, wing.matrix))
      }
    })
    bodies.instanceMatrix.needsUpdate = true
    wings.instanceMatrix.needsUpdate = true
  })

  return <primitive object={group} />
}
