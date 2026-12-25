import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { getSunDirection, HORIZON_COLOR, SUN_COLOR, ZENITH_COLOR } from './atmosphereConfig'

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
varying vec3 vDirection;
void main() {
  vec3 direction = normalize(vDirection);
  float height = max(0.0, direction.y);
  vec3 color = mix(uHorizonColor, uZenithColor, 1.0 - exp(-height * 3.2));

  float facing = max(0.0, dot(direction, uSunDirection));
  float lowSky = exp(-height * 2.5);
  color += uSunColor * (pow(facing, 6.0) * 0.16 * lowSky + pow(facing, 90.0) * 0.45);
  color += uSunColor * smoothstep(0.99965, 0.9999, facing) * 8.0;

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
      uHorizonColor: { value: new THREE.Color(HORIZON_COLOR) },
      uZenithColor: { value: new THREE.Color(ZENITH_COLOR) },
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
