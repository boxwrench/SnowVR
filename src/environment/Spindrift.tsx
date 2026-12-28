import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { LAB_UNIFORMS } from '../lab/snowLab'
import type { RideableDeformationField } from '../snow/RideableDeformationField'
import { createSprayPoints } from './SnowSpray'
import { crestLift, WIND } from './crestLift'
import { SprayPool } from './sprayPool'

/** Places looked at each second for a crest to blow from. */
const LOOKS = 420

interface SpindriftProps {
  readonly riderPositionRef: React.RefObject<THREE.Vector3>
  readonly deformationField: RideableDeformationField
}

/** Snow the wind lifts off ridges ahead of the rider. The ribbons on the ground are drawn by the snow itself. */
export function Spindrift({ riderPositionRef, deformationField }: SpindriftProps) {
  const pool = useMemo(() => new SprayPool(260), [])
  const { points, geometry, material } = useMemo(() => createSprayPoints(pool, 1.5, 0.6, { value: 1 }), [pool])
  const owed = useRef(0)
  const scratch = useMemo(() => ({ origin: new THREE.Vector3(), velocity: new THREE.Vector3() }), [])
  useEffect(() => () => {
    geometry.dispose()
    material.dispose()
  }, [geometry, material])

  useFrame((_, delta) => {
    const rider = riderPositionRef.current
    points.visible = LAB_UNIFORMS.drift.value > 0
    if (!points.visible || !rider) {
      pool.clear()
      return
    }
    const dt = Math.min(delta, 0.05)
    const { origin, velocity } = scratch
    for (owed.current += LOOKS * dt; owed.current >= 1; owed.current -= 1) {
      const x = rider.x + (Math.random() - 0.5) * 36
      const z = rider.z + Math.random() * 42 - 4
      if (Math.random() > crestLift(deformationField.getHeight, x, z)) continue
      origin.set(x, deformationField.getHeight(x, z) + 0.12, z)
      const gust = 5 + Math.random() * 4
      velocity.set(WIND.x * gust, 2.4, WIND.z * gust)
      pool.emit(1, origin, velocity, 0.5)
    }
    pool.step(dt, deformationField.getHeight)
    geometry.attributes.position.needsUpdate = true
    geometry.attributes.aLife.needsUpdate = true
  })

  return <primitive object={points} />
}
