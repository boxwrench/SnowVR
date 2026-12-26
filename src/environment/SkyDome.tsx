import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { getSunDirection, SKY_UNIFORMS, SUN_COLOR } from './atmosphereConfig'

/** 1 where there are northern lights. */
export const AURORA_UNIFORM = { value: 0 }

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
varying vec3 vDirection;
void main() {
  vec3 direction = normalize(vDirection);
  float height = max(0.0, direction.y);
  vec3 color = mix(uHorizonColor, uZenithColor, 1.0 - exp(-height * 3.2));

  float facing = max(0.0, dot(direction, uSunDirection));
  float lowSky = exp(-height * 2.5);
  color += uSunColor * (pow(facing, 6.0) * 0.16 * lowSky + pow(facing, 90.0) * 0.45);
  color += uSunColor * smoothstep(0.99965, 0.9999, facing) * 8.0;

  if (uAurora > 0.0 && direction.y > 0.05) {
    // Curtains of light, folded by a few slow waves and fixed to the sky.
    float angle = atan(direction.x, direction.z);
    for (int i = 0; i < 2; i += 1) {
      float n = float(i);
      float hem = 0.3 + n * 0.2 + 0.07 * sin(angle * 3.0 + n * 2.1) + 0.035 * sin(angle * 8.0 + n);
      float above = (direction.y - hem) / (0.24 + 0.06 * sin(angle * 5.0 + n * 4.0));
      float curtain = smoothstep(0.0, 0.08, above) * exp(-max(0.0, above) * 2.6);
      float rays = 0.65 + 0.35 * sin(angle * 46.0 + sin(angle * 9.0) * 4.0 + n);
      color += mix(vec3(0.04, 0.75, 0.62), vec3(0.62, 0.1, 0.85), clamp(above * 1.2 + n * 0.45, 0.0, 1.0))
        * curtain * rays * uAurora * (0.55 - n * 0.12);
    }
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
      uAurora: AURORA_UNIFORM,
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
