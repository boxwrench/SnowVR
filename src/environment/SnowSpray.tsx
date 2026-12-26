import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { RideableDeformationField } from '../snow/RideableDeformationField'
import { PUFF_RATE, throwFrom } from '../powers/castImpact'
import type { ShapeQueue } from '../snow/ShapeQueue'
import { createSnowLightingUniforms } from '../snow/snowLightingChunk'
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

const vertexShader = `
attribute float aLife;
uniform float uViewportHeight;
uniform float uPuff;
varying float vLife;
varying vec3 vToViewer;
void main() {
  vLife = aLife;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vToViewer = cameraPosition - world.xyz;
  vec4 mvPosition = viewMatrix * world;
  gl_Position = projectionMatrix * mvPosition;
  // Puffs swell as they thin out.
  float metres = mix(0.85, 0.16, aLife) * uPuff;
  gl_PointSize = aLife <= 0.0 ? 0.0
    : min(160.0, metres * projectionMatrix[1][1] * uViewportHeight * 0.5 / max(0.1, -mvPosition.z));
}
`

const fragmentShader = `
uniform vec3 uSunDirection;
uniform vec3 uSunColor;
uniform vec3 uShadeColor;
varying float vLife;
varying vec3 vToViewer;
void main() {
  if (vLife <= 0.0) discard;
  float radius = length(gl_PointCoord - 0.5) * 2.0;
  float alpha = smoothstep(1.0, 0.0, radius) * vLife * 0.55;
  if (alpha < 0.01) discard;
  // Powder between the viewer and the sun lights up.
  float through = pow(max(0.0, dot(-normalize(vToViewer), uSunDirection)), 4.0);
  vec3 color = uShadeColor * 0.5 + uSunColor * (1.0 + through * 1.6);
  gl_FragColor = vec4(color, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`

/** Draws a pool of powder as soft puffs lit by the sun, `puff` times the size a board throws. */
export function createSprayPoints(pool: SprayPool, puff = 1) {
  const size = new THREE.Vector2()
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(pool.positions, 3))
  geometry.setAttribute('aLife', new THREE.BufferAttribute(pool.life, 1))
  const material = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: { ...createSnowLightingUniforms(), uViewportHeight: { value: 1 }, uPuff: { value: puff } },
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
