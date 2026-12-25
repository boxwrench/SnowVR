import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { iceChunk, worldNoiseChunk } from '../snow/iceChunk'
import { createSnowLightingUniforms, shareAir, snowLightingChunk } from '../snow/snowLightingChunk'
import { type IceRibbon, RIBBON_LIFE, RIBBON_PIECE, RIBBON_WARNING, RIBBON_WIDTH } from './IceRibbon'

const THICKNESS = 0.35
/** Pieces overlap a little, so a bend shows no gaps. */
const OVERLAP = 0.6
const GROW_SECONDS = 0.18

const vertexShader = `
#include <common>
#include <fog_pars_vertex>
attribute float aLife;
varying vec3 vWorldPosition;
varying vec3 vNormalWorld;
varying float vAcross;
varying float vLife;
void main() {
  vLife = aLife;
  vAcross = position.x / ${(RIBBON_WIDTH / 2).toFixed(3)};
  // Icicles: the underside hangs lower toward the middle.
  vec3 shaped = position;
  if (position.y < -0.01) shaped.x *= 0.72;
  vec4 world = modelMatrix * instanceMatrix * vec4(shaped, 1.0);
  vWorldPosition = world.xyz;
  vNormalWorld = normalize(mat3(instanceMatrix) * normal);
  vec4 mvPosition = viewMatrix * world;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`

const fragmentShader = `
#include <common>
#include <fog_pars_fragment>
${worldNoiseChunk}
${snowLightingChunk}
${iceChunk}
varying vec3 vWorldPosition;
varying vec3 vNormalWorld;
varying float vAcross;
varying float vLife;
void main() {
  vec3 toViewer = cameraPosition - vWorldPosition;
  float viewDistance = length(toViewer);
  vec3 V = toViewer / viewDistance;
  vec3 N = normalize(vNormalWorld);
  vec2 ground = vWorldPosition.xz;

  // It cracks up before it goes, starting from the thin edges.
  float failing = 1.0 - clamp(vLife / ${RIBBON_WARNING.toFixed(1)}, 0.0, 1.0);
  float crumble = valueNoise(ground * 3.0) + (1.0 - abs(vAcross)) * 0.5;
  if (failing > 0.0 && crumble < failing * 1.1 - 0.1) discard;

  vec3 albedo = iceAlbedo(ground, viewDistance);
  float frost = smoothstep(0.86, 0.98, abs(vAcross));
  float shatter = plateCracks(ground * 1.4, 0.02 + failing * 0.3) * smoothstep(0.0, 0.3, failing);
  albedo = mix(albedo, vec3(0.85, 0.96, 1.0), max(frost * 0.8, shatter));

  // Thin ice glows: light reaches the sides and the underside through it.
  vec3 color = shadeSnow(albedo, N, uSunDirection, V, 1.0, 1.0, 0.5 + frost * 0.5);
  color += albedo * uShadeColor * 0.35 * (1.0 - max(0.0, N.y));
  vec3 H = normalize(uSunDirection + V);
  float fresnel = 0.04 + 0.96 * pow(1.0 - max(0.0, dot(N, V)), 5.0);
  color = mix(color, uShadeColor * 0.75, min(0.35, fresnel * 0.7));
  color += uSunColor * min(4.0, D_GGX(max(0.0, dot(N, H)), 0.16) * 0.12) * max(0.0, dot(N, uSunDirection));
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`

/** Draws every living piece of an ice bridge in one call. */
export function IceRibbonMesh({ ribbon }: { readonly ribbon: IceRibbon }) {
  const { mesh, life } = useMemo(() => {
    const geometry = new THREE.BoxGeometry(RIBBON_WIDTH, THICKNESS, RIBBON_PIECE + OVERLAP)
    // The riding surface is the top face, so it sits at the piece's own height.
    geometry.translate(0, -THICKNESS / 2, 0)
    const life = new THREE.InstancedBufferAttribute(new Float32Array(ribbon.pieces.length), 1)
    geometry.setAttribute('aLife', life)
    const material = shareAir(new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, createSnowLightingUniforms()]),
      fog: true,
    }))
    const mesh = new THREE.InstancedMesh(geometry, material, ribbon.pieces.length)
    mesh.frustumCulled = false
    mesh.count = 0
    return { mesh, life }
  }, [ribbon])
  const object = useMemo(() => new THREE.Object3D(), [])

  useEffect(() => () => {
    mesh.geometry.dispose()
    mesh.material.dispose()
    mesh.dispose()
  }, [mesh])

  useFrame(() => {
    let drawn = 0
    for (const piece of ribbon.pieces) {
      if (piece.life <= 0) continue
      const grown = Math.min(1, (RIBBON_LIFE - piece.life) / GROW_SECONDS + 0.2)
      object.position.set(piece.x, piece.y, piece.z)
      object.rotation.set(-Math.atan(piece.slope), piece.heading, 0, 'YXZ')
      object.scale.set(grown, 1, 1)
      object.updateMatrix()
      mesh.setMatrixAt(drawn, object.matrix)
      life.setX(drawn, piece.life)
      drawn += 1
    }
    mesh.count = drawn
    mesh.visible = drawn > 0
    if (drawn === 0) return
    mesh.instanceMatrix.needsUpdate = true
    life.needsUpdate = true
  })

  return <primitive object={mesh} />
}
