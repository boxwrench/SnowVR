import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { createSnowLightingUniforms, snowLightingChunk } from '../snow/snowLightingChunk'
import { gradientNoise3D } from '../snow/terrainMath'
import { FAR_PEAK_RADIUS, HORIZON_COLOR, NEAR_PEAK_RADIUS, ROCK_COLOR } from './atmosphereConfig'

interface PeakRing {
  readonly radius: number
  /** Metres between the lowest pass and the highest summit. */
  readonly minHeight: number
  readonly maxHeight: number
  /** How far the foot of the range extends toward the viewer. */
  readonly footDepth: number
  readonly seed: number
  /** Aerial perspective: how far the ring dissolves into the horizon. */
  readonly haze: number
}

const PEAK_RINGS: readonly PeakRing[] = [
  { radius: FAR_PEAK_RADIUS, minHeight: 70, maxHeight: 250, footDepth: 190, seed: 37.4, haze: 0.55 },
  { radius: NEAR_PEAK_RADIUS, minHeight: 15, maxHeight: 125, footDepth: 120, seed: 4.2, haze: 0.28 },
]

const AROUND = 288
const ROWS = 14
/** Matches the run's fall, so the range follows the valley downhill. */
const VALLEY_SLOPE = 0.12
const BASE_DROP = 40

/** 0..1 with sharp crests, the profile of eroded ridgelines. */
function ridged(x: number, y: number, z: number): number {
  return 1 - Math.min(1, Math.abs(gradientNoise3D(x, y, z)) * 2.2)
}

function createPeakGeometry(ring: PeakRing): THREE.BufferGeometry {
  const positions = new Float32Array(AROUND * ROWS * 3)
  for (let row = 0; row < ROWS; row += 1) {
    const climb = row / (ROWS - 1)
    for (let column = 0; column < AROUND; column += 1) {
      const angle = (column / AROUND) * Math.PI * 2
      // Sampling noise on a circle closes the range on itself with no seam.
      const cos = Math.cos(angle)
      const sin = Math.sin(angle)
      const summit = 0.6 * ridged(cos * 1.9, sin * 1.9, ring.seed)
        + 0.28 * ridged(cos * 4.7, sin * 4.7, ring.seed + 11.7)
        + 0.12 * ridged(cos * 10.5, sin * 10.5, ring.seed + 23.4)
      const crest = ring.minHeight + (ring.maxHeight - ring.minHeight) * summit * summit

      // Spurs and gullies running down the face; strongest at mid-height.
      const spur = ridged(cos * 6.5 + climb * 0.7, sin * 6.5, ring.seed + climb * 1.6) - 0.5
      const radius = ring.radius - ring.footDepth * (1 - climb)
        - spur * 46 * Math.sin(climb * Math.PI * 0.85)
      const x = cos * radius
      const z = sin * radius
      const offset = (row * AROUND + column) * 3
      positions[offset] = x
      positions[offset + 1] = -z * VALLEY_SLOPE - BASE_DROP
        + (crest + BASE_DROP) * Math.pow(climb, 1.35)
      positions[offset + 2] = z
    }
  }

  const indices: number[] = []
  for (let row = 0; row < ROWS - 1; row += 1) {
    for (let column = 0; column < AROUND; column += 1) {
      const next = (column + 1) % AROUND
      const low = row * AROUND
      const high = low + AROUND
      // Wound to face the viewer at the centre of the ring.
      indices.push(low + column, high + column, high + next)
      indices.push(low + column, high + next, low + next)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

const vertexShader = `
varying vec3 vWorldPosition;
varying vec3 vWorldNormal;
void main() {
  vWorldPosition = (modelMatrix * vec4(position, 1.0)).xyz;
  vWorldNormal = normal;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorldPosition, 1.0);
}
`

const fragmentShader = `
#include <common>
${snowLightingChunk}
uniform vec3 uHazeColor;
uniform vec3 uRockColor;
uniform float uHaze;
varying vec3 vWorldPosition;
varying vec3 vWorldNormal;
void main() {
  vec3 N = normalize(gl_FrontFacing ? vWorldNormal : -vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPosition);
  // Snow cannot hold on the steepest faces.
  float rock = smoothstep(0.46, 0.3, N.y);
  vec3 albedo = mix(vec3(0.93, 0.95, 0.98), uRockColor * 1.6, rock * 0.75);
  vec3 color = shadeSnow(albedo, N, uSunDirection, V, 1.0, 1.0, 0.0);

  // Haze pools in the valley and thins toward the summits.
  float altitude = clamp((vWorldPosition.y + vWorldPosition.z * ${VALLEY_SLOPE}) / 220.0, 0.0, 1.0);
  color = mix(color, uHazeColor, mix(min(1.0, uHaze + 0.55), uHaze, altitude));

  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`

/** Two sunlit alpine ranges enclosing the valley. */
export function DistantMountains({ riderPositionRef }: {
  readonly riderPositionRef: React.RefObject<THREE.Vector3>
}) {
  const groupRef = useRef<THREE.Group>(null)
  // Too far away to approach within one run, so the ranges travel with the rider.
  useFrame(() => {
    const z = riderPositionRef.current?.z ?? 0
    groupRef.current?.position.set(0, -z * VALLEY_SLOPE, z)
  })
  const rings = useMemo(() => PEAK_RINGS.map((ring) => ({
    ring,
    geometry: createPeakGeometry(ring),
    material: new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        ...createSnowLightingUniforms(),
        uHazeColor: { value: new THREE.Color(HORIZON_COLOR) },
        uRockColor: { value: new THREE.Color(ROCK_COLOR) },
        uHaze: { value: ring.haze },
      },
      // Haze is baked per ring; scene fog would flatten both to one colour.
      fog: false,
      side: THREE.DoubleSide,
    }),
  })), [])

  useEffect(() => () => {
    for (const { geometry, material } of rings) {
      geometry.dispose()
      material.dispose()
    }
  }, [rings])

  return (
    <group ref={groupRef}>
      {rings.map(({ ring, geometry, material }) => (
        <mesh key={ring.radius} geometry={geometry} material={material} frustumCulled={false} />
      ))}
    </group>
  )
}
