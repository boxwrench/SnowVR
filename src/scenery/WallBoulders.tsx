import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import type { GameWorld } from '../game/gameWorld'
import { installTestHook } from '../ui/testHook'
import { stepBoulders } from './boulders'
import { createPropMaterial } from './propMaterial'
import { createBoulderGeometry } from './sceneryGeometry'

const MOST = 64

/** Rocks in the snow walls, thrown clear when a Push opens them, and the great ones that roll. */
export function WallBoulders({ world }: { readonly world: GameWorld }) {
  const object = useMemo(() => new THREE.Object3D(), [])
  const mesh = useMemo(() => {
    const mesh = new THREE.InstancedMesh(createBoulderGeometry(), createPropMaterial(), MOST)
    mesh.frustumCulled = false
    return mesh
  }, [])

  useEffect(() => () => {
    mesh.geometry.dispose()
    ;(mesh.material as THREE.Material).dispose()
    mesh.dispose()
  }, [mesh])

  useEffect(() => installTestHook({
    rollers: () => ({
      smashed: world.rollers.smashed,
      bumps: world.rollers.bumps,
      places: world.rollers.list.map(({ stage, position }) => ({ stage, at: position.toArray() })),
    }),
  }), [world])

  useFrame((_, delta) => {
    const { boulders, rollers, surface } = world
    const { list } = rollers
    mesh.count = Math.min(MOST, boulders.length + list.length)
    mesh.visible = mesh.count > 0
    if (!mesh.visible) return
    stepBoulders(boulders, (x, z) => surface.getSnowHeight(x, z), Math.min(delta, 0.05))
    for (let i = 0; i < mesh.count; i += 1) {
      const { position, rotation, size } = i < list.length ? list[i] : boulders[i - list.length]
      object.position.copy(position)
      object.rotation.copy(rotation)
      object.scale.setScalar(size)
      object.updateMatrix()
      mesh.setMatrixAt(i, object.matrix)
    }
    mesh.instanceMatrix.needsUpdate = true
  })

  return <primitive object={mesh} />
}
