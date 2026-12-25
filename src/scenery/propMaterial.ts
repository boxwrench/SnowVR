import * as THREE from 'three'
import { createSnowLightingUniforms, shareAir, snowLightingChunk } from '../snow/snowLightingChunk'

const vertexShader = `
#include <common>
#include <fog_pars_vertex>
attribute vec3 aColor;
attribute vec3 aTraits;
#ifdef USE_TINT
attribute vec3 aTint;
#endif
varying vec3 vColor;
varying vec3 vTraits;
varying vec3 vWorldPosition;
varying vec3 vWorldNormal;
void main() {
  vColor = aColor;
  #ifdef USE_TINT
  vColor = mix(vColor, aTint, aTraits.z);
  #endif
  vTraits = aTraits;
  mat4 place = modelMatrix * instanceMatrix;
  vec4 world = place * vec4(position, 1.0);
  vWorldPosition = world.xyz;
  // Divided by the squared scale, so squashed copies are still lit correctly.
  mat3 turn = mat3(place);
  vec3 stretch = vec3(dot(turn[0], turn[0]), dot(turn[1], turn[1]), dot(turn[2], turn[2]));
  vWorldNormal = normalize(turn * (normal / stretch));
  vec4 mvPosition = viewMatrix * world;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`

const fragmentShader = `
#include <common>
#include <fog_pars_fragment>
${snowLightingChunk}
varying vec3 vColor;
varying vec3 vTraits;
varying vec3 vWorldPosition;
varying vec3 vWorldNormal;
void main() {
  vec3 V = normalize(cameraPosition - vWorldPosition);
  vec3 N = normalize(vWorldNormal);
  float snow = smoothstep(0.55, 0.72, N.y) * vTraits.x;
  vec3 albedo = mix(vColor, vec3(0.93, 0.95, 0.98), snow);
  vec3 color = shadeSnow(albedo, N, uSunDirection, V, 1.0, 1.0, snow * 0.4 + vTraits.y * 0.6);
  // Snow all around throws light back up into the shaded sides.
  color += albedo * uShadeColor * 0.3 * (1.0 - snow);
  color += vColor * vTraits.y * 0.9;
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`

/** One look for everything built in code, lit by the same sun as the snow. */
export function createPropMaterial(tinted = false): THREE.ShaderMaterial {
  return shareAir(new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, createSnowLightingUniforms()]),
    defines: tinted ? { USE_TINT: '' } : {},
    fog: true,
  }))
}
