import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { COURSE } from '../course/courseProfile'
import { airAt } from '../scenery/zoneAir'
import { DESERT_UNIFORM, GLACIER_UNIFORM, SHADE_UNIFORM } from '../snow/snowLightingChunk'
import {
  EXPOSURE,
  FOG_FAR,
  FOG_NEAR,
  HORIZON_COLOR,
  SKY_UNIFORMS,
  SUN_COLOR,
  SUN_POSITION,
  toneMapped,
} from './atmosphereConfig'
import { AURORA_UNIFORMS, SkyDome } from './SkyDome'

export function Atmosphere({ riderPositionRef }: {
  readonly riderPositionRef: React.RefObject<THREE.Vector3>
}) {
  const fogRef = useRef<THREE.Fog>(null)
  const firstFog = useMemo(() => toneMapped(new THREE.Color(HORIZON_COLOR), EXPOSURE), [])
  const air = useMemo(() => ({
    horizon: SKY_UNIFORMS.uHorizonColor.value,
    zenith: SKY_UNIFORMS.uZenithColor.value,
    shade: SHADE_UNIFORM.value,
  }), [])

  // Each place has its own air. Everything that fades into the distance shares it.
  useFrame((_, delta) => {
    airAt(riderPositionRef.current?.z ?? 0, air)
    DESERT_UNIFORM.value = COURSE.desert ? 1 : 0
    GLACIER_UNIFORM.value = COURSE.glacier ? 1 : 0
    AURORA_UNIFORMS.uAurora.value = COURSE.glacier || COURSE.monster ? 1 : 0
    AURORA_UNIFORMS.uAuroraTime.value += Math.min(delta, 0.05)
    if (fogRef.current) toneMapped(air.horizon, EXPOSURE, fogRef.current.color)
  })

  return (
    <>
      <SkyDome />

      {/* The rider is backlit, so blue sky above and bright snow below carry it. */}
      <hemisphereLight args={['#a9c6ec', '#e6edf6', 1.9]} />
      <directionalLight position={[...SUN_POSITION]} intensity={3.2} color={SUN_COLOR} />

      {/* Shared linear fog. Every fogged material meets the sky's horizon. */}
      <fog ref={fogRef} attach="fog" args={[firstFog, FOG_NEAR, FOG_FAR]} />
    </>
  )
}
