import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { createSnowLightingUniforms, snowLightingChunk } from '../snow/snowLightingChunk'
import { createFarTerrainGeometry } from './farTerrainGeometry'

const vertexShader = `
#include <common>
#include <fog_pars_vertex>
varying vec3 vWorldPosition;
varying vec3 vWorldNormal;
void main() {
  vWorldPosition = (modelMatrix * vec4(position, 1.0)).xyz;
  vWorldNormal = normal;
  vec4 mvPosition = viewMatrix * vec4(vWorldPosition, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`

const fragmentShader = `
#include <common>
#include <fog_pars_fragment>
${snowLightingChunk}
varying vec3 vWorldPosition;
varying vec3 vWorldNormal;
void main() {
  vec3 V = normalize(cameraPosition - vWorldPosition);
  vec3 color = shadeSnow(vec3(0.93, 0.95, 0.98), normalize(vWorldNormal), uSunDirection, V, 1.0, 1.0, 0.0);
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`

/** Snowfield continuing past the detailed patch to the foot of the peaks. */
export function FarTerrain() {
  const geometry = useMemo(() => createFarTerrainGeometry(), [])
  const material = useMemo(() => new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      createSnowLightingUniforms(),
    ]),
    fog: true,
  }), [])
  useEffect(() => () => {
    geometry.dispose()
    material.dispose()
  }, [geometry, material])

  return <mesh geometry={geometry} material={material} frustumCulled={false} />
}
