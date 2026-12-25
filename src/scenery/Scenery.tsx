import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { courseHeight } from '../course/courseProfile'
import { createPropMaterial } from './propMaterial'
import { createSceneryGeometry, SCENERY_KINDS } from './sceneryGeometry'
import { SCENERY } from './sceneryLayout'

/** Everything that stands still on the mountain, one draw call for each kind. */
export function Scenery() {
  const { group, material } = useMemo(() => {
    const material = createPropMaterial()
    const group = new THREE.Group()
    const object = new THREE.Object3D()
    for (const kind of SCENERY_KINDS) {
      const items = SCENERY.filter((item) => item.kind === kind)
      const mesh = new THREE.InstancedMesh(createSceneryGeometry(kind), material, items.length)
      items.forEach(({ x, z, scale, turn }, i) => {
        object.position.set(x, courseHeight(x, z) - 0.15, z)
        object.rotation.set(0, turn, 0)
        object.scale.setScalar(scale)
        object.updateMatrix()
        mesh.setMatrixAt(i, object.matrix)
      })
      mesh.frustumCulled = false
      group.add(mesh)
    }
    return { group, material }
  }, [])

  useEffect(() => () => {
    material.dispose()
    for (const mesh of group.children as THREE.InstancedMesh[]) {
      mesh.geometry.dispose()
      mesh.dispose()
    }
  }, [group, material])

  return <primitive object={group} />
}
