import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { courseHeight } from '../course/courseProfile'
import type { CourseId } from '../course/courses'
import { createPropMaterial } from './propMaterial'
import { createSceneryGeometry, SCENERY_KINDS } from './sceneryGeometry'
import { SCENERY } from './sceneryLayout'

/** Everything that stands still on the mountain, one draw call for each kind. */
export function Scenery({ course }: { readonly course: CourseId }) {
  const material = useMemo(() => createPropMaterial(), [])
  const group = useMemo(() => {
    const group = new THREE.Group()
    const object = new THREE.Object3D()
    for (const kind of SCENERY_KINDS) {
      const items = SCENERY.filter((item) => item.kind === kind)
      const mesh = new THREE.InstancedMesh(createSceneryGeometry(kind), material, Math.max(1, items.length))
      mesh.count = items.length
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
    return group
    // Read again whenever the course changes.
  }, [course, material])

  useEffect(() => () => material.dispose(), [material])
  useEffect(() => () => {
    for (const mesh of group.children as THREE.InstancedMesh[]) {
      mesh.geometry.dispose()
      mesh.dispose()
    }
  }, [group])

  return <primitive object={group} />
}
