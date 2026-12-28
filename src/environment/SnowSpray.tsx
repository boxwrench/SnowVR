import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { LAB_UNIFORMS } from '../lab/snowLab'
import type { RideableDeformationField } from '../snow/RideableDeformationField'
import { PUFF_RATE, throwFrom } from '../powers/castImpact'
import type { ShapeQueue } from '../snow/ShapeQueue'
import { createSnowLightingUniforms } from '../snow/snowLightingChunk'
import { createPuffNoise } from './puffNoise'
import { getSprayRate, SprayPool } from './sprayPool'

/** Rider motion the spray responds to, written by the controller each frame. */
export interface SprayMotion {
  speed: number
  bank: number
  heading: number
  /** World velocity. In a skidding turn this lags behind the heading. */
  velocityX: number
  velocityZ: number
  grounded: boolean
  /** Depth of loose powder under the board, 0 to 1. */
  powder: number
  /** Particles still owed to an impact, thrown all at once. */
  burst: number
  /** Rises each time the rider is moved, so old spray can be dropped. */
  loops: number
}

interface SnowSprayProps {
  readonly riderPositionRef: React.RefObject<THREE.Vector3>
  readonly motionRef: React.RefObject<SprayMotion>
  readonly deformationField: RideableDeformationField
  readonly shapes: ShapeQueue
}

const FULL_BANK = 0.4

// The billows, and the snow lab's other ideas in SnowMaterial.ts, were inspired by
// the snow in dxu's wobble-fx (https://github.com/dxu/wobble-fx). No code is copied.

const vertexShader = `
attribute float aLife;
attribute float aSeed;
uniform float uViewportHeight;
uniform float uPuff;
uniform float uPowder;
uniform vec3 uSunDirection;
varying float vLife;
varying float vSeed;
varying vec3 vSunward; // The sun as the viewer faces it
varying vec3 vToViewer;
void main() {
  vLife = aLife;
  vSeed = aSeed;
  vSunward = (viewMatrix * vec4(uSunDirection, 0.0)).xyz;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vToViewer = cameraPosition - world.xyz;
  vec4 mvPosition = viewMatrix * world;
  gl_Position = projectionMatrix * mvPosition;
  // Puffs swell as they thin out.
  float metres = mix(0.85, 0.16, aLife) * uPuff;
  if (uPowder > 0.5) {
    metres = aSeed < GRAINS ? 0.035
      : aSeed < CLUMPS ? mix(0.03, 0.09, fract(aSeed * 91.7))
      : mix(1.15, 0.3, aLife) * uPuff;
  }
  gl_PointSize = aLife <= 0.0 ? 0.0
    : min(160.0, metres * projectionMatrix[1][1] * uViewportHeight * 0.5 / max(0.1, -mvPosition.z));
}
`

const fragmentShader = `
uniform vec3 uSunDirection;
uniform vec3 uSunColor;
uniform vec3 uShadeColor;
uniform float uPowder;
uniform float uDensity;
uniform sampler2D uPuffNoise;
varying float vLife;
varying float vSeed;
varying vec3 vSunward;
varying vec3 vToViewer;

/** How much snow a ray through this part of a puff meets. Wind wears the edges away as it ages. */
float puffDensity(vec2 p) {
  float lumps = texture2D(uPuffNoise, p * 0.27 + vec2(vSeed * 7.3, vSeed * 13.1 + (1.0 - vLife) * 0.08)).r;
  return smoothstep(0.0, 0.95, 1.0 - length(p) + (lumps - 0.6) * 1.7 - (1.0 - vLife) * 0.3);
}

/** Grains that glitter, clumps that tumble, and billows that shade themselves. */
vec4 powder(float through) {
  vec2 p = (gl_PointCoord - 0.5) * vec2(2.0, -2.0);
  float radius = length(p);
  if (radius > 1.0) discard;
  if (vSeed < GRAINS) return vec4(uSunColor * (1.3 + through * 2.0), min(1.0, vLife * 3.0));
  if (vSeed < CLUMPS) {
    float edge = 0.35 + 0.65 * texture2D(uPuffNoise, p * 0.16 + vSeed * 9.0).r;
    if (radius > edge) discard;
    vec3 normal = vec3(p / edge, sqrt(max(0.0, 1.0 - radius * radius / (edge * edge))));
    float lit = max(0.0, dot(normal, vSunward) * 0.6 + 0.4);
    return vec4(uShadeColor * 0.55 + uSunColor * lit * 1.1, min(1.0, vLife * 4.0));
  }
  float density = puffDensity(p) * (1.0 - smoothstep(0.5, 1.0, radius));
  if (density < 0.01) discard;
  // Snow standing between here and the sun keeps the light off.
  float covered = puffDensity(p + vSunward.xy * 0.45) * 0.7 + density * 0.3;
  float lit = exp(-covered * 1.5);
  vec3 color = uShadeColor * 0.7 + uSunColor * lit * (1.5 + through * 1.8);
  return vec4(color, density * min(1.0, vLife * 1.8) * 0.8);
}

void main() {
  if (vLife <= 0.0) discard;
  float radius = length(gl_PointCoord - 0.5) * 2.0;
  float alpha = smoothstep(1.0, 0.0, radius) * vLife * 0.55;
  if (uPowder < 0.5 && alpha < 0.01) discard;
  // Powder between the viewer and the sun lights up.
  float through = pow(max(0.0, dot(-normalize(vToViewer), uSunDirection)), 4.0);
  gl_FragColor = vec4(uShadeColor * 0.5 + uSunColor * (1.0 + through * 1.6), alpha);
  if (uPowder > 0.5) gl_FragColor = powder(through);
  gl_FragColor.a *= uDensity;
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`

let puffNoise: THREE.DataTexture | undefined

/** Draws a pool of powder as soft puffs lit by the sun, `puff` times the size a board throws. */
export function createSprayPoints(pool: SprayPool, puff = 1, density = 1, billowing: { value: number } = LAB_UNIFORMS.powder) {
  puffNoise ??= createPuffNoise()
  const size = new THREE.Vector2()
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(pool.positions, 3))
  geometry.setAttribute('aLife', new THREE.BufferAttribute(pool.life, 1))
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(Float32Array.from(pool.life, Math.random), 1))
  const material = new THREE.ShaderMaterial({
    // Shares of the powder that are fine grains, and thrown clumps after them.
    defines: { GRAINS: '0.2', CLUMPS: '0.3' },
    vertexShader,
    fragmentShader,
    uniforms: {
      ...createSnowLightingUniforms(),
      uViewportHeight: { value: 1 },
      uPuff: { value: puff },
      uDensity: { value: density },
      uPowder: billowing,
      uPuffNoise: { value: puffNoise },
    },
    transparent: true,
    depthWrite: false,
  })
  const points = new THREE.Points(geometry, material)
  points.frustumCulled = false
  points.renderOrder = 2
  points.onBeforeRender = (renderer) => {
    // In VR the active target is the headset layer, not the page canvas.
    const target = renderer.getRenderTarget()
    material.uniforms.uViewportHeight.value = target
      ? target.height
      : renderer.getDrawingBufferSize(size).y
    material.uniformsNeedUpdate = true
  }
  return { points, geometry, material }
}

/** Powder thrown by the board: a wisp when gliding, a fan in a hard turn. */
export function SnowSpray({ riderPositionRef, motionRef, deformationField, shapes }: SnowSprayProps) {
  const pool = useMemo(() => new SprayPool(), [])
  const owed = useRef(0)
  const owedPuffs = useRef(0)
  const seenLoops = useRef(0)
  const scratch = useMemo(() => ({
    origin: new THREE.Vector3(),
    velocity: new THREE.Vector3(),
  }), [])

  const { points, geometry, material } = useMemo(() => createSprayPoints(pool), [pool])

  useEffect(() => () => {
    geometry.dispose()
    material.dispose()
  }, [geometry, material])

  useFrame((_, delta) => {
    const rider = riderPositionRef.current
    const motion = motionRef.current
    if (!rider || !motion) return
    const dt = Math.min(delta, 0.05)

    if (motion.loops !== seenLoops.current) {
      seenLoops.current = motion.loops
      owed.current = 0
      pool.clear()
    }

    if (motion.burst > 0) {
      scratch.origin.set(rider.x, rider.y + 0.1, rider.z)
      scratch.velocity.set(motion.velocityX * 0.35, 3.2, motion.velocityZ * 0.35)
      pool.emit(Math.floor(motion.burst), scratch.origin, scratch.velocity, 3)
      motion.burst = 0
    }

    for (const shape of shapes.active) {
      owedPuffs.current += PUFF_RATE[shape.kind] * dt
      while (owedPuffs.current >= 1) {
        owedPuffs.current -= 1
        throwFrom(shape, Math.random, scratch.origin, scratch.velocity)
        scratch.origin.y = deformationField.getHeight(scratch.origin.x, scratch.origin.z) + 0.1
        pool.emit(1, scratch.origin, scratch.velocity, 0.8)
      }
    }

    // Deep powder billows even at a crawl.
    if (motion.grounded) {
      owed.current += (getSprayRate(motion.speed, motion.bank)
        + motion.powder * Math.min(1, motion.speed) * 160) * dt
    }
    const count = Math.floor(owed.current)
    owed.current -= count
    if (count > 0) {
      const forwardX = Math.sin(motion.heading)
      const forwardZ = Math.cos(motion.heading)
      // Positive bank is a right turn, which throws snow to the rider's left.
      const turn = THREE.MathUtils.clamp(motion.bank / FULL_BANK, -1, 1)
      const outward = turn * (2.2 + motion.speed * 0.34)
      scratch.origin.set(
        rider.x - forwardX * 0.8 + forwardZ * turn * 0.3,
        rider.y + 0.05,
        rider.z - forwardZ * 0.8 - forwardX * turn * 0.3,
      )
      scratch.velocity.set(
        motion.velocityX * 0.75 + forwardZ * outward,
        1.2 + motion.speed * 0.08 + Math.abs(turn) * motion.speed * 0.26,
        motion.velocityZ * 0.75 - forwardX * outward,
      )
      pool.emit(count, scratch.origin, scratch.velocity, 1)
    }

    pool.step(dt, deformationField.getHeight)
    geometry.attributes.position.needsUpdate = true
    geometry.attributes.aLife.needsUpdate = true
  })

  return <primitive object={points} />
}
