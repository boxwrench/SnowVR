import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import type { CourseId } from '../course/courses'
import { iceChunk, worldNoiseChunk } from '../snow/iceChunk'
import { rockChunk } from '../snow/rockChunk'
import { createSnowLightingUniforms, shareAir, snowLightingChunk } from '../snow/snowLightingChunk'
import type { RideableDeformationField } from '../snow/RideableDeformationField'
import { TERRAIN_HALF_SIZE } from '../snow/terrainMath'
import { createFarTerrainGeometry } from './farTerrainGeometry'

const vertexShader = `
#include <common>
#include <fog_pars_vertex>
varying vec3 vWorldPosition;
attribute float aIce;
varying vec3 vWorldNormal;
varying float vIce;
void main() {
  vIce = aIce;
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
${worldNoiseChunk}
${snowLightingChunk}
${rockChunk}
${iceChunk}
uniform float uWindowCentreZ;
varying vec3 vWorldPosition;
varying vec3 vWorldNormal;
varying float vIce;
void main() {
  // The detailed snow is drawn here instead.
  vec2 fromWindow = abs(vWorldPosition.xz - vec2(0.0, uWindowCentreZ));
  if (max(fromWindow.x, fromWindow.y) < WINDOW_HALF) discard;
  vec3 V = normalize(cameraPosition - vWorldPosition);
  vec3 N = normalize(vWorldNormal);
  float cliff = smoothstep(0.78, 0.58, N.y);
  vec3 albedo = mix(vec3(0.93, 0.95, 0.98), cliffAlbedo(vWorldPosition), cliff);
  if (vIce > 0.0) albedo = mix(albedo, iceAlbedo(vWorldPosition.xz, 100.0), smoothstep(0.35, 0.85, vIce));
  vec3 color = shadeSnow(albedo, N, uSunDirection, V, 1.0, 1.0, 0.0) + cliffBounce(albedo) * cliff;
  if (vIce > 0.0) color += riverGlow(vIce, 0.0, 0.0);
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`

interface FarTerrainProps {
  readonly deformationField: RideableDeformationField
  readonly course: CourseId
}

/** The rest of the mountain, out to the foot of the peaks. */
export function FarTerrain({ deformationField, course }: FarTerrainProps) {
  const geometry = useMemo(() => createFarTerrainGeometry(), [course]) // Read again whenever the course changes.
  const material = useMemo(() => shareAir(new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      createSnowLightingUniforms(),
      {
        uWindowCentreZ: { value: 0 },
      },
    ]),
    defines: { WINDOW_HALF: (TERRAIN_HALF_SIZE - 0.2).toFixed(2) },
    fog: true,
  })), [])
  useEffect(() => () => geometry.dispose(), [geometry])
  useEffect(() => () => material.dispose(), [material])

  useFrame(() => {
    material.uniforms.uWindowCentreZ.value = deformationField.centreZ
  })

  return <mesh geometry={geometry} material={material} frustumCulled={false} />
}
