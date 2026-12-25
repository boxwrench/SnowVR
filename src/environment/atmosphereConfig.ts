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

export const SUN_COLOR = '#fff0dc'
/** Colour all distant ground and peaks dissolve into. */
export const HORIZON_COLOR = '#b4cbe6'
export const ZENITH_COLOR = '#235394'
/** Skylight filling every shadow. Shaded snow is blue, never grey. */
export const SHADE_COLOR = '#7a9fdc'
/** Shared by the renderer and the fog colour, which must agree. */
export const EXPOSURE = 0.9
export const DEEP_ICE_COLOR = '#024773'
/** Sky colours in view now, shared by the dome and the peaks' haze. */
export const SKY_UNIFORMS = {
  uHorizonColor: { value: new THREE.Color(HORIZON_COLOR) },
  uZenithColor: { value: new THREE.Color(ZENITH_COLOR) },
}
export const ROCK_COLOR = '#6b6e78'

/** Linear fog range, in metres, shared by every fogged material. */
export const FOG_NEAR = 60
export const FOG_FAR = 700

export const NEAR_PEAK_RADIUS = 520
export const FAR_PEAK_RADIUS = 760

/**
 * ACES tone mapping as three.js applies it. Scene fog is mixed in after tone
 * mapping, so its colour has to be mapped here to meet the sky without a line.
 */
export function toneMapped(
  color: THREE.Color,
  exposure: number,
  target = new THREE.Color(),
): THREE.Color {
  const r = (color.r * exposure) / 0.6
  const g = (color.g * exposure) / 0.6
  const b = (color.b * exposure) / 0.6
  const fit = (v: number) => (v * (v + 0.0245786) - 0.000090537)
    / (v * (0.983729 * v + 0.432951) + 0.238081)
  const x = fit(0.59719 * r + 0.35458 * g + 0.04823 * b)
  const y = fit(0.076 * r + 0.90834 * g + 0.01566 * b)
  const z = fit(0.0284 * r + 0.13383 * g + 0.83777 * b)
  const clamp = (v: number) => THREE.MathUtils.clamp(v, 0, 1)
  return target.setRGB(
    clamp(1.60475 * x - 0.53108 * y - 0.07367 * z),
    clamp(-0.10208 * x + 1.10813 * y - 0.00605 * z),
    clamp(-0.00327 * x - 0.07276 * y + 1.07602 * z),
  )
}

/** Writes the normalized sun direction into `target` and returns it. */
export function getSunDirection(target: THREE.Vector3): THREE.Vector3 {
  return target
    .set(SUN_POSITION[0], SUN_POSITION[1], SUN_POSITION[2])
    .normalize()
}
