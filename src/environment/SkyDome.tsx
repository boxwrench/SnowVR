import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { getSunDirection, SKY_UNIFORMS, SUN_COLOR } from './atmosphereConfig'

/** Northern lights, 0 to 1, and the seconds they have been drifting. */
export const AURORA_UNIFORMS = { uAurora: { value: 0 }, uAuroraTime: { value: 0 } }

const vertexShader = `
varying vec3 vDirection;
void main() {
  vDirection = position;
  // Rotation only: the sky never gets closer. z = w pins it to the far plane.
  vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
  gl_Position = clip.xyww;
}
`

const fragmentShader = `
#include <common>
#include <dithering_pars_fragment>
uniform vec3 uSunDirection;
uniform vec3 uSunColor;
uniform vec3 uHorizonColor;
uniform vec3 uZenithColor;
uniform float uAurora;
uniform float uAuroraTime;
varying vec3 vDirection;

/** One hanging curtain: a wavy hem, bright below and fading upward, in slow upright rays. */
float curtain(vec2 sky, float hem, float seed) {
  float t = uAuroraTime * 0.05 + seed;
  float wave = hem + 0.07 * sin(sky.x * 2.3 + t) + 0.035 * sin(sky.x * 5.1 - t * 1.4 + seed);
  float above = sky.y - wave;
  float rays = 0.65 + 0.35 * sin(sky.x * 31.0 + 4.0 * sin(sky.x * 6.0 + t)) * sin(sky.x * 13.0 - t);
  float patches = smoothstep(-0.5, 0.7, sin(sky.x * 1.7 + seed * 2.0 + t * 0.6));
  return smoothstep(-0.015, 0.025, above) * exp(-max(0.0, above) * 7.5) * rays * patches;
}

void main() {
  vec3 direction = normalize(vDirection);
  float height = max(0.0, direction.y);
  vec3 color = mix(uHorizonColor, uZenithColor, 1.0 - exp(-height * 3.2));

  float facing = max(0.0, dot(direction, uSunDirection));
  float lowSky = exp(-height * 2.5);
  color += uSunColor * (pow(facing, 6.0) * 0.16 * lowSky + pow(facing, 90.0) * 0.45);
  color += uSunColor * smoothstep(0.99965, 0.9999, facing) * 8.0;

  if (uAurora > 0.0 && direction.y > 0.0) {
    // Angle across the sky, measured from downhill, so its seam is behind the rider.
    vec2 sky = vec2(atan(direction.x, direction.z), direction.y);
    float green = curtain(sky, 0.17, 0.6) + 0.7 * curtain(sky, 0.4, 3.9);
    float violet = curtain(sky, 0.29, 2.2);
    color += uAurora * (vec3(0.08, 0.85, 0.50) * green + vec3(0.62, 0.16, 0.85) * violet)
      * smoothstep(3.1, 2.4, abs(sky.x));
  }

  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <dithering_fragment>
}
`

/** Clear alpine sky with a warm glow around the low sun. */
export function SkyDome() {
  const material = useMemo(() => new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {
      uSunDirection: { value: getSunDirection(new THREE.Vector3()) },
      uSunColor: { value: new THREE.Color(SUN_COLOR) },
      ...SKY_UNIFORMS,
      ...AURORA_UNIFORMS,
    },
    side: THREE.BackSide,
    depthWrite: false,
    dithering: true,
  }), [])
  useEffect(() => () => material.dispose(), [material])

  return (
    <mesh material={material} renderOrder={-10} frustumCulled={false}>
      <sphereGeometry args={[1, 32, 24]} />
    </mesh>
  )
}
