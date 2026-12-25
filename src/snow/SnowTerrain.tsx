import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { installTestHook } from '../ui/testHook'
import { SnowDeformationBuffer } from './SnowDeformationBuffer'
import { createSnowMaterial } from './SnowMaterial'
import { SnowShadowPass } from './SnowShadowPass'
import {
  TERRAIN_GRADIENT_DATA,
  TERRAIN_GRID_SIZE,
  TERRAIN_HEIGHT_DATA,
  TERRAIN_SEGMENTS,
  TERRAIN_SIZE,
} from './terrainMath'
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

interface SnowTerrainProps {
  readonly brushRef: React.RefObject<BrushState>
  readonly windDecay: number
  readonly glintScale: number
  readonly glintIntensity: number
  readonly deformationField: RideableDeformationField
  readonly riderPositionRef: React.RefObject<THREE.Vector3>
}

export function SnowTerrain({
  brushRef,
  windDecay,
  glintScale,
  glintIntensity,
  deformationField,
  riderPositionRef,
}: SnowTerrainProps) {
  const { camera, gl } = useThree()
  const meshRef = useRef<THREE.Mesh>(null)
  const activity = useRef(createDeformationActivityState())

  // 1024x1024 Quest-optimized deformation FBO buffer
  const deformationBuffer = useMemo(() => new SnowDeformationBuffer(1024), [])
  const terrainHeightMap = useMemo(() => {
    const texture = new THREE.DataTexture(
      TERRAIN_HEIGHT_DATA,
      TERRAIN_GRID_SIZE,
      TERRAIN_GRID_SIZE,
      THREE.RedFormat,
      THREE.FloatType,
    )
    texture.minFilter = THREE.NearestFilter
    texture.magFilter = THREE.NearestFilter
    texture.wrapS = THREE.ClampToEdgeWrapping
    texture.wrapT = THREE.ClampToEdgeWrapping
    texture.generateMipmaps = false
    texture.needsUpdate = true
    return texture
  }, [])

  const terrainGradientMap = useMemo(() => {
    const texture = new THREE.DataTexture(
      TERRAIN_GRADIENT_DATA,
      TERRAIN_GRID_SIZE,
      TERRAIN_GRID_SIZE,
      THREE.RGBAFormat,
      THREE.FloatType,
    )
    texture.minFilter = THREE.NearestFilter
    texture.magFilter = THREE.NearestFilter
    texture.wrapS = THREE.ClampToEdgeWrapping
    texture.wrapT = THREE.ClampToEdgeWrapping
    texture.generateMipmaps = false
    texture.needsUpdate = true
    return texture
  }, [])

  const snowMaterial = useMemo(
    () =>
      createSnowMaterial(
        terrainHeightMap,
        terrainGradientMap,
        TERRAIN_GRID_SIZE,
        TERRAIN_SIZE,
      ),
    [terrainGradientMap, terrainHeightMap],
  )

  const shadowPass = useMemo(() => new SnowShadowPass(terrainHeightMap), [terrainHeightMap])
  const shadowFrame = useRef(0)
  const shadowStale = useRef(true)

  // The GPU field starts empty here, including after a lost WebGL context, so
  // the snow the board rides has to start empty with it.
  useEffect(() => deformationField.clear(), [deformationBuffer, deformationField])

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
    }),
    screenPosition: (x, z) => {
      const point = new THREE.Vector3(x, deformationField.getHeight(x, z), z).project(camera)
      return [(point.x + 1) / 2, (1 - point.y) / 2]
    },
    settle: (seconds) => {
      for (let step = 0; step < seconds * 72; step += 1) {
        deformationBuffer.update(gl, 1 / 72, IDLE_BRUSH, windDecay)
        deformationField.update(1 / 72, IDLE_BRUSH, windDecay)
      }
    },
  }), [brushRef, camera, deformationBuffer, deformationField, gl, windDecay])

  useEffect(() => {
    return () => {
      shadowPass.dispose()
      deformationBuffer.dispose()
      terrainHeightMap.dispose()
      terrainGradientMap.dispose()
      snowMaterial.dispose()
    }
  }, [deformationBuffer, shadowPass, snowMaterial, terrainGradientMap, terrainHeightMap])

  useFrame((_, delta) => {
    gameTime.current += Math.min(delta, 0.05)
    const brush = brushRef.current ?? IDLE_BRUSH

    // The GPU deformation texture and the CPU collision mirror are two views of
    // one simulation, so they must be suspended and resumed together. Gating
    // only the GPU pass lets the CPU field keep decaying against a frozen
    // texture: after a long idle you would see a trench that is no longer there
    // to ride.
    // `berm` is a multiplier on depth, not an independent input, so it is not
    // part of this test: a nonzero berm with zero depth stamps nothing.
    const hasBrushInput = brush.depth !== 0 || brush.ice !== 0 || brush.wetness !== 0
    const activityStep = stepDeformationActivity(activity.current, delta, hasBrushInput)
    activity.current = activityStep.state

    if (activityStep.shouldSimulate) {
      // Update GPU ping-pong deformation FBO with direct ref read
      deformationBuffer.update(gl, delta, brush, windDecay)
      deformationField.update(delta, brush, windDecay)
    }

    // Shadows follow the snow at half rate while it moves. `shadowStale` keeps
    // one more render owed, so the settled shape always gets a final shadow.
    shadowFrame.current += 1
    if (activityStep.shouldSimulate) shadowStale.current = true
    if (shadowStale.current && (!activityStep.shouldSimulate || shadowFrame.current % 2 === 0)) {
      shadowPass.render(gl, deformationBuffer.texture)
      shadowStale.current = false
    }

    // Pass latest deformation texture to snow material
    snowMaterial.uniforms.uDeformationMap.value = deformationBuffer.texture
    snowMaterial.uniforms.uShadowMap.value = shadowPass.texture
    if (riderPositionRef.current) {
      snowMaterial.uniforms.uRiderPosition.value.copy(riderPositionRef.current)
    }
    snowMaterial.uniforms.uGlintScale.value = glintScale
    snowMaterial.uniforms.uGlintIntensity.value = glintIntensity
  })

  return (
    <mesh
      ref={meshRef}
      rotation={[-Math.PI / 2, 0, 0]}
      position={[0, 0, 0]}
      material={snowMaterial}
    >
      {/* 256x256 Quest 3 balanced vertex grid (65k vertices) */}
      <planeGeometry args={[TERRAIN_SIZE, TERRAIN_SIZE, TERRAIN_SEGMENTS, TERRAIN_SEGMENTS]} />
    </mesh>
  )
}
