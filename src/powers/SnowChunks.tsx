import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { GameWorld } from '../game/gameWorld'
import { CHUNK_RATE, ChunkPool, throwFrom } from './castImpact'

/** Lumps of snow heaved out by a cast. */
export function SnowChunks({ world }: { readonly world: GameWorld }) {
  const pool = useMemo(() => new ChunkPool(), [])
  const owed = useRef(0)
  const scratch = useMemo(() => ({
    origin: new THREE.Vector3(),
    velocity: new THREE.Vector3(),
    object: new THREE.Object3D(),
  }), [])
  const mesh = useMemo(() => {
    const mesh = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(1, 0),
      new THREE.MeshStandardMaterial({ color: '#dfe9f5', roughness: 1, flatShading: true }),
      pool.chunks.length,
    )
    mesh.frustumCulled = false
    mesh.count = 0
    return mesh
  }, [pool])

  useEffect(() => () => {
    mesh.geometry.dispose()
    mesh.material.dispose()
    mesh.dispose()
  }, [mesh])

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05)
    const { origin, velocity, object } = scratch
    for (const shape of world.shapes.active) {
      owed.current += CHUNK_RATE[shape.kind] * dt
      while (owed.current >= 1) {
        owed.current -= 1
        throwFrom(shape, Math.random, origin, velocity)
        origin.y = world.snow.getHeight(origin.x, origin.z) + 0.2
        pool.emit(origin, velocity)
      }
    }
    pool.step(dt, world.snow.getHeight)
    let drawn = 0
    for (const chunk of pool.chunks) {
      if (chunk.size === 0) continue
      object.position.copy(chunk.position)
      object.rotation.copy(chunk.rotation)
      object.scale.setScalar(chunk.size)
      object.updateMatrix()
      mesh.setMatrixAt(drawn, object.matrix)
      drawn += 1
    }
    mesh.count = drawn
    mesh.visible = drawn > 0
    if (drawn > 0) mesh.instanceMatrix.needsUpdate = true
  })

  return <primitive object={mesh} />
}
