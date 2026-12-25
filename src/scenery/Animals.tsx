import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import type { GameWorld } from '../game/gameWorld'
import type { CourseId } from '../course/courses'
import { createAnimalGeometry } from './animalGeometry'
import { ANIMAL_KINDS, createAnimals, stepAnimals, type Animal } from './animals'
import { createPropMaterial } from './propMaterial'

const SIZE = { reindeer: 1.15, hare: 1.1, goat: 1.1, seal: 1, eagle: 1.25 }

/** Wildlife beside the run, one draw call for each kind. */
export function Animals({ world, course }: { readonly world: GameWorld; readonly course: CourseId }) {
  const { surface, rider } = world
  const material = useMemo(() => createPropMaterial(), [])
  const { group, herds } = useMemo(() => {
    const animals = createAnimals(surface.getStandingHeight)
    const group = new THREE.Group()
    const herds = ANIMAL_KINDS.map((kind) => {
      const members: Animal[] = animals.filter((animal) => animal.kind === kind)
      const mesh = new THREE.InstancedMesh(createAnimalGeometry(kind), material, members.length)
      mesh.frustumCulled = false
      group.add(mesh)
      return { kind, members, mesh }
    })
    return { group, herds }
  }, [course, material, surface])
  const object = useMemo(() => new THREE.Object3D(), [])

  useEffect(() => () => material.dispose(), [material])
  useEffect(() => () => {
    for (const { mesh } of herds) {
      mesh.geometry.dispose()
      mesh.dispose()
    }
  }, [herds])

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05)
    for (const { kind, members, mesh } of herds) {
      stepAnimals(members, rider.position, dt, surface.getStandingHeight)
      members.forEach((animal, i) => {
        object.position.copy(animal.position)
        object.rotation.set(animal.pitch, animal.heading, animal.roll, 'YXZ')
        object.scale.setScalar(SIZE[kind])
        object.updateMatrix()
        mesh.setMatrixAt(i, object.matrix)
      })
      mesh.instanceMatrix.needsUpdate = true
    }
  })

  return <primitive object={group} />
}
