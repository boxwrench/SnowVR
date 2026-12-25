import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { createSnowLightingUniforms, snowLightingChunk } from '../snow/snowLightingChunk'
import type { RideableDeformationField } from '../snow/RideableDeformationField'
import { TERRAIN_HALF_SIZE } from '../snow/terrainMath'
import { ROCK_COLOR } from './atmosphereConfig'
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
uniform float uWindowCentreZ;
uniform vec3 uRockColor;
varying vec3 vWorldPosition;
varying vec3 vWorldNormal;
void main() {
  // The detailed snow is drawn here instead.
  vec2 fromWindow = abs(vWorldPosition.xz - vec2(0.0, uWindowCentreZ));
  if (max(fromWindow.x, fromWindow.y) < WINDOW_HALF) discard;
  vec3 V = normalize(cameraPosition - vWorldPosition);
  vec3 N = normalize(vWorldNormal);
  vec3 albedo = mix(vec3(0.93, 0.95, 0.98), uRockColor, smoothstep(0.65, 0.4, N.y));
  vec3 color = shadeSnow(albedo, N, uSunDirection, V, 1.0, 1.0, 0.0);
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`

interface FarTerrainProps {
  readonly deformationField: RideableDeformationField
}

/** The rest of the mountain, out to the foot of the peaks. */
export function FarTerrain({ deformationField }: FarTerrainProps) {
  const geometry = useMemo(() => createFarTerrainGeometry(), [])
  const material = useMemo(() => new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      createSnowLightingUniforms(),
      {
        uWindowCentreZ: { value: 0 },
        uRockColor: { value: new THREE.Color(ROCK_COLOR) },
      },
    ]),
    defines: { WINDOW_HALF: (TERRAIN_HALF_SIZE - 0.2).toFixed(2) },
    fog: true,
  }), [])
  useEffect(() => () => {
    geometry.dispose()
    material.dispose()
  }, [geometry, material])

  useFrame(() => {
    material.uniforms.uWindowCentreZ.value = deformationField.centreZ
  })

  return <mesh geometry={geometry} material={material} frustumCulled={false} />
}
