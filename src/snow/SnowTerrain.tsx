import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import {
  COURSE_COLUMNS,
  COURSE_GRADIENT,
  COURSE_MAP,
  COURSE_ROWS,
} from '../course/courseMap'
import { installTestHook } from '../ui/testHook'
import { SnowDeformationBuffer } from './SnowDeformationBuffer'
import { createSnowMaterial } from './SnowMaterial'
import { SnowShadowPass } from './SnowShadowPass'
import type { ShapeQueue } from './ShapeQueue'
import { createShape } from './snowShape'
import { windowCentreFor, windowRow } from './snowWindow'
import { TERRAIN_SEGMENTS, TERRAIN_SIZE } from './terrainMath'
import { RideableDeformationField } from './RideableDeformationField'
import {
  createDeformationActivityState,
  stepDeformationActivity,
} from './deformationActivity'

export interface BrushState {
  pos: THREE.Vector3
  depth: number
  berm: number
  ice: number
  wetness: number
  affectsRide: boolean
  maxDepression: number
  maxBerm: number
}

export function createIdleBrush(): BrushState {
  return {
    pos: new THREE.Vector3(999, 999, 0.5),
    depth: 0,
    berm: 1.2,
    ice: 0,
    wetness: 0,
    affectsRide: false,
    maxDepression: 1,
    maxBerm: 1,
  }
}

const IDLE_BRUSH = createIdleBrush()

function createCourseTexture(
  data: Float32Array<ArrayBuffer>,
  format: THREE.PixelFormat,
): THREE.DataTexture {
  const texture = new THREE.DataTexture(data, COURSE_COLUMNS, COURSE_ROWS, format, THREE.FloatType)
  // Sampled at exact texel centres; float textures are not reliably filterable.
  texture.minFilter = THREE.NearestFilter
  texture.magFilter = THREE.NearestFilter
  texture.generateMipmaps = false
  texture.needsUpdate = true
  return texture
}

interface SnowTerrainProps {
  readonly brushRef: React.RefObject<BrushState>
  readonly windDecay: number
  readonly glintScale: number
  readonly glintIntensity: number
  readonly deformationField: RideableDeformationField
  readonly riderPositionRef: React.RefObject<THREE.Vector3>
  readonly shapes: ShapeQueue
  /** Changes with every new run, which may be on another mountain. */
  readonly run: number
}

export function SnowTerrain({
  brushRef,
  windDecay,
  glintScale,
  glintIntensity,
  deformationField,
  riderPositionRef,
  shapes,
  run,
}: SnowTerrainProps) {
  const { camera, gl } = useThree()
  const meshRef = useRef<THREE.Mesh>(null)
  const activity = useRef(createDeformationActivityState())

  // 1024x1024 Quest-optimized deformation FBO buffer
  const courseMap = useMemo(() => createCourseTexture(COURSE_MAP, THREE.RGBAFormat), [])
  const deformationBuffer = useMemo(() => new SnowDeformationBuffer(courseMap, 1024), [courseMap])
  const courseGradient = useMemo(() => createCourseTexture(COURSE_GRADIENT, THREE.RGFormat), [])
  const snowMaterial = useMemo(
    () => createSnowMaterial(courseMap, courseGradient, TERRAIN_SIZE),
    [courseGradient, courseMap],
  )

  const shadowPass = useMemo(() => new SnowShadowPass(courseMap), [courseMap])
  const shadowFrame = useRef(0)
  const shadowStale = useRef(true)

  // The GPU field starts empty here, including after a lost WebGL context, so
  // the snow the board rides has to start empty with it.
  useEffect(() => {
    deformationField.clear()
    shapes.clear()
    deformationField.centreZ = deformationBuffer.centreZ
  }, [deformationBuffer, deformationField, shapes])

  // The course arrays hold a different mountain now, or the same one with fresh snow.
  const freshRun = useRef(false)
  useEffect(() => {
    courseMap.needsUpdate = true
    courseGradient.needsUpdate = true
    freshRun.current = true
  }, [courseGradient, courseMap, run])

  const gameTime = useRef(0)
  useEffect(() => installTestHook({
    gameTime: () => gameTime.current,
    brushPosition: () => {
      const position = brushRef.current?.pos
      return position ? [position.x, position.y] : [0, 0]
    },
    sampleSnow: (x, z) => ({
      gpu: deformationBuffer.readHeight(gl, x, z),
      cpu: deformationField.getHeightOffset(x, z),
      ice: deformationField.getIce(x, z),
    }),
    cast: (kind, x, z, heading, strength) => {
      shapes.add(createShape(kind, x, z, heading, strength))
    },
    screenPosition: (x, z) => {
      const point = new THREE.Vector3(x, deformationField.getHeight(x, z), z).project(camera)
      return [(point.x + 1) / 2, (1 - point.y) / 2]
    },
    settle: (seconds) => {
      for (let step = 0; step < seconds * 72; step += 1) {
        deformationBuffer.update(gl, 1 / 72, IDLE_BRUSH, windDecay)
        deformationField.update(1 / 72, IDLE_BRUSH, windDecay)
      }
      // Leaves the simulation suspended, as it would be after this long at rest.
      activity.current = createDeformationActivityState()
    },
  }), [brushRef, camera, deformationBuffer, deformationField, gl, shapes, windDecay])

  useEffect(() => {
    return () => {
      shadowPass.dispose()
      deformationBuffer.dispose()
      courseMap.dispose()
      courseGradient.dispose()
      snowMaterial.dispose()
    }
  }, [courseGradient, courseMap, deformationBuffer, shadowPass, snowMaterial])

  useFrame((_, delta) => {
    gameTime.current += Math.min(delta, 0.05)
    const brush = brushRef.current ?? IDLE_BRUSH

    if (freshRun.current) {
      freshRun.current = false
      deformationBuffer.clear(gl)
      deformationField.clear()
      activity.current = createDeformationActivityState()
      shadowStale.current = true
      shadowFrame.current = 1
    }

    // Both copies of the snow slide together, whether or not either is active.
    const centreZ = windowCentreFor(riderPositionRef.current?.z ?? 0, deformationBuffer.centreZ)
    if (centreZ !== deformationBuffer.centreZ) {
      deformationBuffer.scrollTo(gl, centreZ)
      deformationField.scrollTo(centreZ)
      shadowStale.current = true
      shadowFrame.current = 1
    }
    meshRef.current?.position.setZ(centreZ)
    snowMaterial.uniforms.uWindowRow.value = windowRow(centreZ)

    // The GPU deformation texture and the CPU collision mirror are two views of
    // one simulation, so they must be suspended and resumed together. Gating
    // only the GPU pass lets the CPU field keep decaying against a frozen
    // texture: after a long idle you would see a trench that is no longer there
    // to ride.
    // `berm` is a multiplier on depth, not an independent input, so it is not
    // part of this test: a nonzero berm with zero depth stamps nothing.
    shapes.step(Math.min(delta, 0.05))
    const hasBrushInput = shapes.active.length > 0 || brush.depth !== 0 || brush.ice !== 0 || brush.wetness !== 0
    const activityStep = stepDeformationActivity(activity.current, delta, hasBrushInput)
    activity.current = activityStep.state

    if (activityStep.shouldSimulate) {
      // Update GPU ping-pong deformation FBO with direct ref read
      deformationBuffer.update(gl, delta, brush, windDecay, shapes.active)
      deformationField.update(delta, brush, windDecay, shapes.active)
    }

    // Shadows follow the snow at half rate while it moves. `shadowStale` keeps
    // one more render owed, so the settled shape always gets a final shadow.
    shadowFrame.current += 1
    if (activityStep.shouldSimulate) shadowStale.current = true
    if (shadowStale.current && (!activityStep.shouldSimulate || shadowFrame.current % 2 === 0)) {
      shadowPass.render(gl, deformationBuffer.texture, centreZ)
      shadowStale.current = false
    }

    // Pass latest deformation texture to snow material
    snowMaterial.uniforms.uDeformationMap.value = deformationBuffer.texture
    snowMaterial.uniforms.uShadowMap.value = shadowPass.texture
    if (riderPositionRef.current) {
      snowMaterial.uniforms.uRiderPosition.value.copy(riderPositionRef.current)
    }
    snowMaterial.uniforms.uTime.value = gameTime.current
    snowMaterial.uniforms.uGlintScale.value = glintScale
    snowMaterial.uniforms.uGlintIntensity.value = glintIntensity
  })

  return (
    <mesh
      ref={meshRef}
      rotation={[-Math.PI / 2, 0, 0]}
      frustumCulled={false}
      material={snowMaterial}
    >
      {/* 256x256 cells for Quest 3, plus one ring that folds down as a skirt */}
      <planeGeometry args={[TERRAIN_SIZE, TERRAIN_SIZE, TERRAIN_SEGMENTS + 2, TERRAIN_SEGMENTS + 2]} />
    </mesh>
  )
}
