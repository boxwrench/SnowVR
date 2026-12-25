import {
  FOG_FAR,
  FOG_NEAR,
  HORIZON_COLOR,
  SUN_COLOR,
  SUN_POSITION,
} from './atmosphereConfig'
import { SkyDome } from './SkyDome'

export function Atmosphere() {
  return (
    <>
      <SkyDome />

      {/* The rider is backlit, so blue sky above and bright snow below carry it. */}
      <hemisphereLight args={['#a9c6ec', '#e6edf6', 1.9]} />
      <directionalLight position={[...SUN_POSITION]} intensity={3.2} color={SUN_COLOR} />

      {/* Shared linear fog. Every fogged material blends into HORIZON_COLOR. */}
      <fog attach="fog" args={[HORIZON_COLOR, FOG_NEAR, FOG_FAR]} />
    </>
  )
}
