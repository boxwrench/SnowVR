import * as THREE from 'three'
import {
  EXPOSURE,
  FOG_FAR,
  FOG_NEAR,
  HORIZON_COLOR,
  SUN_COLOR,
  SUN_POSITION,
  toneMapped,
} from './atmosphereConfig'
import { SkyDome } from './SkyDome'

const FOG_COLOR = toneMapped(new THREE.Color(HORIZON_COLOR), EXPOSURE)

export function Atmosphere() {
  return (
    <>
      <SkyDome />

      {/* The rider is backlit, so blue sky above and bright snow below carry it. */}
      <hemisphereLight args={['#a9c6ec', '#e6edf6', 1.9]} />
      <directionalLight position={[...SUN_POSITION]} intensity={3.2} color={SUN_COLOR} />

      {/* Shared linear fog. Every fogged material meets the sky's horizon. */}
      <fog attach="fog" args={[FOG_COLOR, FOG_NEAR, FOG_FAR]} />
    </>
  )
}
