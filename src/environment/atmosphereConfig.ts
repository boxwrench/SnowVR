import * as THREE from 'three'

/**
 * Single source of truth for sky, fog, sun, and backdrop framing.
 *
 * The run is lit by a low sun ahead and to one side of downhill, so ridges are
 * backlit and every ripple throws a blue shadow toward the rider.
 */
export const SUN_ELEVATION_DEGREES = 18
/** Measured from downhill (+Z) toward +X. */
export const SUN_AZIMUTH_DEGREES = 35

const elevation = THREE.MathUtils.degToRad(SUN_ELEVATION_DEGREES)
const azimuth = THREE.MathUtils.degToRad(SUN_AZIMUTH_DEGREES)

export const SUN_POSITION: readonly [number, number, number] = [
  Math.sin(azimuth) * Math.cos(elevation) * 100,
  Math.sin(elevation) * 100,
  Math.cos(azimuth) * Math.cos(elevation) * 100,
]

export const SUN_COLOR = '#ffdbab'
/** Colour all distant ground and peaks dissolve into. */
export const HORIZON_COLOR = '#b4cbe6'
export const ZENITH_COLOR = '#235394'
/** Skylight filling every shadow. Shaded snow is blue, never grey. */
export const SHADE_COLOR = '#6c98e0'
export const DEEP_ICE_COLOR = '#024773'
export const ROCK_COLOR = '#2d3138'

/** Linear fog range, in metres, shared by every fogged material. */
export const FOG_NEAR = 60
export const FOG_FAR = 700

export const NEAR_PEAK_RADIUS = 520
export const FAR_PEAK_RADIUS = 760

/** Writes the normalized sun direction into `target` and returns it. */
export function getSunDirection(target: THREE.Vector3): THREE.Vector3 {
  return target
    .set(SUN_POSITION[0], SUN_POSITION[1], SUN_POSITION[2])
    .normalize()
}
