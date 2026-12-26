import * as THREE from 'three'
import {
  getSunDirection,
  SHADE_COLOR,
  SUN_COLOR,
} from '../environment/atmosphereConfig'

/**
 * Lighting shared by the detailed patch, the far ground, and the peaks, so all
 * snow in view responds to the same sun. Inputs are unit vectors; `shadow`,
 * `cavity`, and `thinness` are 0..1.
 */
export const snowLightingChunk = `
uniform vec3 uSunDirection;
uniform vec3 uSunColor;
uniform vec3 uShadeColor;
uniform float uDesert;
uniform float uGlacier;

vec3 shadeSnow(vec3 albedo, vec3 N, vec3 L, vec3 V, float shadow, float cavity, float thinness) {
  // Light entering snow leaves a little beyond the terminator, so it wraps.
  float diffuse = max(0.0, (dot(N, L) + 0.02) / 1.02);
  vec3 sun = uSunColor * diffuse * shadow * 2.3;
  vec3 sky = uShadeColor * mix(0.14, 0.42, N.y * 0.5 + 0.5);
  // Sun shining through thin edges toward the viewer.
  float through = pow(max(0.0, dot(-V, L)), 3.0) * thinness * shadow;
  return albedo * (sun + sky) * cavity + uSunColor * through * 0.7;
}
`

/** Skylight colour. One uniform for every material, so the whole view shifts together. */
export const SHADE_UNIFORM: THREE.IUniform<THREE.Color> = { value: new THREE.Color(SHADE_COLOR) }
/** 1 where the cliffs are striped orange and purple. */
export const DESERT_UNIFORM = { value: 0 }
/** 1 where the cliffs are blue ice. */
export const GLACIER_UNIFORM = { value: 0 }

/** Merging uniforms copies them; this puts the shared one back. */
export function shareAir<T extends THREE.ShaderMaterial>(material: T): T {
  material.uniforms.uShadeColor = SHADE_UNIFORM
  material.uniforms.uDesert = DESERT_UNIFORM
  material.uniforms.uGlacier = GLACIER_UNIFORM
  return material
}

export function createSnowLightingUniforms(): Record<string, THREE.IUniform> {
  return {
    uSunDirection: { value: getSunDirection(new THREE.Vector3()) },
    uSunColor: { value: new THREE.Color(SUN_COLOR) },
    uShadeColor: SHADE_UNIFORM,
    uDesert: DESERT_UNIFORM,
    uGlacier: GLACIER_UNIFORM,
  }
}
