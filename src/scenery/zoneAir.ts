import * as THREE from 'three'
import { HORIZON_COLOR, SHADE_COLOR, ZENITH_COLOR } from '../environment/atmosphereConfig'

export interface Air {
  readonly horizon: THREE.Color
  readonly zenith: THREE.Color
  /** Skylight that fills every shadow. */
  readonly shade: THREE.Color
}

function air(horizon: string, zenith: string, shade: string): Air {
  return { horizon: new THREE.Color(horizon), zenith: new THREE.Color(zenith), shade: new THREE.Color(shade) }
}

/** The colour of the air at points along the run, blended between them. */
const PLACES: readonly (readonly [number, Air])[] = [
  [40, air('#ffce8a', '#2f6cc0', '#7f9fd8')],
  [125, air(HORIZON_COLOR, ZENITH_COLOR, SHADE_COLOR)],
  [260, air('#9dbbe2', '#1c4586', '#7197d8')],
  [335, air('#a5dde2', '#1f6f9c', '#6fb2d6')],
  [440, air('#ffae78', '#4560b4', '#8c9ade')],
]

export function createAir(): Air {
  return air(HORIZON_COLOR, ZENITH_COLOR, SHADE_COLOR)
}

/** Writes the air at a distance down the run into `out`. */
export function airAt(z: number, out: Air): Air {
  let next = PLACES.findIndex(([at]) => at > z)
  if (next === -1) next = PLACES.length
  const [fromZ, from] = PLACES[Math.max(0, next - 1)]
  const [toZ, to] = PLACES[Math.min(PLACES.length - 1, next)]
  const blend = toZ === fromZ ? 0 : THREE.MathUtils.smoothstep(z, fromZ, toZ)
  out.horizon.lerpColors(from.horizon, to.horizon, blend)
  out.zenith.lerpColors(from.zenith, to.zenith, blend)
  out.shade.lerpColors(from.shade, to.shade, blend)
  return out
}
