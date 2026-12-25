import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import type { GameWorld } from '../game/gameWorld'
import { LowPoly } from '../scenery/lowPoly'
import { createPropMaterial } from '../scenery/propMaterial'
import { placeTape, stepQuests } from './quests'
import type { StarId } from './stars'

const SIZE = 1.3

function createCassette(): THREE.BufferGeometry {
  const model = new LowPoly()
  model.add(new THREE.BoxGeometry(1.5, 0.95, 0.2), { color: '#ff2fa8', glow: 0.3 })
  for (const face of [-1, 1]) {
    const turn = [0, face === 1 ? 0 : Math.PI, 0] as const
    model.add(new THREE.PlaneGeometry(1.26, 0.6), { color: '#ffe93b', glow: 0.35 }, [0, 0.1, face * 0.105], turn)
    model.add(new THREE.PlaneGeometry(1.26, 0.1), { color: '#23d9ff', glow: 0.35 }, [0, 0.33, face * 0.11], turn)
    model.add(new THREE.PlaneGeometry(0.86, 0.3), { color: '#2b0a5e' }, [0, 0.05, face * 0.11], turn)
    for (const side of [-1, 1]) {
      model.add(new THREE.CircleGeometry(0.11, 8), { color: '#ffffff', glow: 0.4 }, [side * 0.27, 0.05, face * 0.118], turn)
    }
  }
  model.add(new THREE.BoxGeometry(0.9, 0.16, 0.26), { color: '#7a35e8', glow: 0.2 }, [0, -0.42, 0])
  return model.build()
}

/** Watches for stars, and draws the hidden tape until it is found. */
export function QuestKeeper({ world, playing, onStar }: {
  readonly world: GameWorld
  readonly playing: boolean
  readonly onStar: (star: StarId) => void
}) {
  const { quests, rider, flock, tricks, surface } = world
  const mesh = useMemo(() => {
    const cassette = new THREE.InstancedMesh(createCassette(), createPropMaterial(), 1)
    cassette.frustumCulled = false
    return cassette
  }, [])
  const scratch = useMemo(() => ({ object: new THREE.Object3D(), place: new THREE.Vector3(), clock: 0 }), [])
  useEffect(() => () => {
    mesh.geometry.dispose()
    ;(mesh.material as THREE.Material).dispose()
    mesh.dispose()
  }, [mesh])

  useFrame((_, delta) => {
    if (playing) stepQuests(quests, rider, flock, tricks, surface.getStandingHeight)
    else quests.fresh = null
    if (quests.fresh) onStar(quests.fresh)

    const { object, place } = scratch
    scratch.clock += Math.min(delta, 0.05)
    placeTape(surface.getStandingHeight, place)
    object.position.copy(place)
    object.position.y += 0.3 + Math.sin(scratch.clock * 2) * 0.15
    object.rotation.set(0, scratch.clock * 1.4, 0.12)
    object.scale.setScalar(quests.earned.has('tape') ? 1e-4 : SIZE)
    object.updateMatrix()
    mesh.setMatrixAt(0, object.matrix)
    mesh.instanceMatrix.needsUpdate = true
  })

  return <primitive object={mesh} />
}
