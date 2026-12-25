import { useFrame, useThree } from '@react-three/fiber'
import { useXR, useXRInputSourceState, XROrigin } from '@react-three/xr'
import { useCallback, useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { AVAILABLE_SPELLS, type SpellEffect } from '../experiments/SpellManager'
import type { SprayMotion } from '../environment/SnowSpray'
import type { BrushState } from '../snow/SnowTerrain'
import type { RideableDeformationField } from '../snow/RideableDeformationField'
import {
  SkiPenguinCharacter,
  type CharacterMotion,
} from '../character/SkiPenguinCharacter'
import {
  CARVE_MAX_BERM,
  CARVE_MAX_DEPRESSION,
  CARVE_MIN_RADIUS,
  CARVE_TRAIL_OFFSET,
} from '../snow/brushCaps'
import { COURSE } from '../course/courseProfile'
import { createRunCycle, stepRunCycle } from '../course/runCycle'
import { installTestHook } from '../ui/testHook'
import {
  createMovementKeyState,
  resetMovementKeys,
  sampleQuestInput,
  shouldEmitTelemetry,
  updateMovementKey,
  type SurferTelemetry,
} from './inputState'
import { getXrChaseYaw } from './chaseCamera'
import { createContactShadowMaterial } from './contactShadowMaterial'
import { resolveTerrainAim } from './terrainAim'
import { createRider, placeRider, stepRider, type RiderInput } from '../ride/riderMotion'
import { RideSurface } from '../ride/RideSurface'
import { orientToSurface } from './surfaceOrientation'

interface SnowSurferControllerProps {
  readonly activeSpell: SpellEffect
  readonly onSelectSpell?: (spell: SpellEffect) => void
  readonly brushRef: React.RefObject<BrushState>
  readonly followCamera?: boolean
  readonly desktopCasting?: boolean
  readonly onVrCastingChange?: (casting: boolean) => void
  readonly onTelemetry?: (telemetry: SurferTelemetry) => void
  readonly riderPositionRef: React.RefObject<THREE.Vector3>
  readonly sprayMotionRef: React.RefObject<SprayMotion>
  readonly deformationField: RideableDeformationField
}

export function SnowSurferController({
  activeSpell,
  onSelectSpell,
  brushRef,
  followCamera = true,
  desktopCasting = false,
  onVrCastingChange,
  onTelemetry,
  riderPositionRef,
  sprayMotionRef,
  deformationField,
}: SnowSurferControllerProps) {
  const { camera, pointer, raycaster } = useThree()
  const session = useXR((state) => state.session)

  // XR Controller inputs
  const leftController = useXRInputSourceState('controller', 'left')
  const rightController = useXRInputSourceState('controller', 'right')

  // Character Physics State
  const surface = useMemo(() => new RideSurface(deformationField), [deformationField])
  const rider = useMemo(() => {
    const state = createRider()
    placeRider(state, surface, 0, 0)
    return state
  }, [surface])
  const riderInput = useRef<RiderInput>({ turn: 0, forward: 0, boost: false, brake: 0 })
  const runCycle = useRef(createRunCycle())
  const terrainNormal = useRef(new THREE.Vector3(0, 1, 0))
  /** Drawn tilt. Follows the slope on snow and levels out in the air. */
  const bodyNormal = useRef(new THREE.Vector3(0, 1, 0))
  const cameraPull = useRef(0)
  const cameraHeight = useRef(0)

  // Aiming Target Position
  const aimTargetPos = useRef<THREE.Vector3>(new THREE.Vector3(0, 0, 0))
  const castOrigin = useRef(new THREE.Vector3())
  const controllerDirection = useRef(new THREE.Vector3())

  // VR 3rd-Person Origin Tracking
  const xrOriginPos = useRef<THREE.Vector3>(new THREE.Vector3(0, 5, 8))
  const xrOriginYaw = useRef<number>(getXrChaseYaw(0))

  // Last spell change timestamp for button debouncing
  const lastSpellChangeTime = useRef<number>(0)
  const lastHapticTime = useRef<number>(0)
  const lastVrCasting = useRef(false)
  const lastTelemetry = useRef<SurferTelemetry | undefined>(undefined)
  const lastTelemetryTime = useRef(0)

  // Desktop Key States
  const keys = useRef(createMovementKeyState())

  // Reused every frame. Allocating these inside useFrame produced roughly 850
  // objects per second, and the resulting GC pauses are felt as judder in VR.
  const scratch = useMemo(
    () => ({
      moveDir: new THREE.Vector3(),
      groundPlane: new THREE.Plane(new THREE.Vector3(0, 1, 0), 0),
      planeHit: new THREE.Vector3(),
      camOffset: new THREE.Vector3(),
      targetCamPos: new THREE.Vector3(),
    }),
    [],
  )

  const characterGroupRef = useRef<THREE.Group>(null)
  const characterMotionRef = useRef<CharacterMotion>({ bankRoll: 0, speed: 0 })
  const contactShadowMaterial = useMemo(() => createContactShadowMaterial(), [])

  useEffect(() => () => contactShadowMaterial.dispose(), [contactShadowMaterial])
  const boardGroupRef = useRef<THREE.Group>(null)
  const xrOriginRef = useRef<THREE.Group>(null)
  const aimReticleRef = useRef<THREE.Group>(null)
  const transitionVeilRef = useRef<THREE.Mesh>(null)
  const transitionVeilMaterialRef = useRef<THREE.MeshBasicMaterial>(null)

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      updateMovementKey(keys.current, e.key, true)
    }

    const handleKeyUp = (e: KeyboardEvent) => {
      updateMovementKey(keys.current, e.key, false)
    }
    const resetInput = () => resetMovementKeys(keys.current)
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') resetInput()
    }

    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)
    window.addEventListener('blur', resetInput)
    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
      window.removeEventListener('blur', resetInput)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [])

  useEffect(() => {
    if (session !== undefined) return
    lastVrCasting.current = false
    onVrCastingChange?.(false)
  }, [onVrCastingChange, session])

  useEffect(() => () => onVrCastingChange?.(false), [onVrCastingChange])

  /** Puts the rider at rest, facing downhill, with the camera already behind. */
  const moveRiderTo = useCallback((x: number, z: number) => {
    placeRider(rider, surface, x, z)
    if (sprayMotionRef.current) sprayMotionRef.current.loops += 1
    cameraHeight.current = rider.position.y
    cameraPull.current = 0
    xrOriginPos.current.set(x, rider.position.y + 3.3, z - 6.5)
    xrOriginYaw.current = getXrChaseYaw(0)
    if (session === undefined) {
      camera.position.copy(xrOriginPos.current)
      camera.lookAt(x, rider.position.y + 1.5, z + 5)
    }
  }, [camera, rider, session, sprayMotionRef, surface])

  useEffect(() => installTestHook({
    teleport: moveRiderTo,
    rider: () => ({
      position: rider.position.toArray(),
      speed: rider.velocity.length(),
      grounded: rider.grounded,
    }),
  }), [moveRiderTo, rider])

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05)

    // ─── 1. XR CONTROLLER INPUT SAMPLING ───
    let turnInput = 0
    let forwardInput = 0
    let boostInput = keys.current.boost
    const leftGamepad = leftController?.inputSource?.gamepad as Gamepad | undefined
    const rightGamepad = rightController?.inputSource?.gamepad as Gamepad | undefined
    const questInput = sampleQuestInput(leftGamepad, rightGamepad)
    turnInput = questInput.turn
    forwardInput = questInput.forward
    boostInput ||= questInput.boost

    const now = performance.now()
    if (questInput.cycleSpell && now - lastSpellChangeTime.current > 350) {
      lastSpellChangeTime.current = now
      const currentIndex = AVAILABLE_SPELLS.findIndex((s) => s.id === activeSpell.id)
      const nextIndex = (currentIndex + 1) % AVAILABLE_SPELLS.length
      onSelectSpell?.(AVAILABLE_SPELLS[nextIndex])
    }

    // Combine desktop & VR steering
    if (keys.current.left) turnInput = 1.0
    if (keys.current.right) turnInput = -1.0
    if (keys.current.forward) forwardInput = 1.0
    if (keys.current.backward) forwardInput = -0.5

    // The run ends at the village: coast to a stop.
    const finished = rider.position.z >= COURSE.finishZ
    if (finished) forwardInput = 0

    if (questInput.casting !== lastVrCasting.current) {
      lastVrCasting.current = questInput.casting
      onVrCastingChange?.(questInput.casting)
    }
    const activeSpellCasting = desktopCasting || questInput.casting

    // ─── 2. RIDING ───
    const input = riderInput.current
    input.turn = turnInput
    input.forward = forwardInput
    input.boost = boostInput
    input.brake = finished ? 3 : 0
    stepRider(rider, input, surface, dt)
    const { position, velocity, heading, bank } = rider
    if (rider.event === 'respawn') moveRiderTo(position.x, position.z)

    // Rest at the village, then start again from the top behind a fade.
    stepRunCycle(runCycle.current, dt, position.z, boostInput)
    if (runCycle.current.restartNow) moveRiderTo(0, 0)
    if (transitionVeilMaterialRef.current) {
      transitionVeilMaterialRef.current.opacity = runCycle.current.opacity
    }
    if (transitionVeilRef.current) {
      transitionVeilRef.current.visible = runCycle.current.opacity > 0
      camera.getWorldPosition(transitionVeilRef.current.position)
    }

    riderPositionRef.current?.copy(position)
    const moveDir = scratch.moveDir.set(Math.sin(heading), 0, Math.cos(heading))

    // Lean with the slope on snow; ease level in the air, ready for the landing.
    if (rider.grounded) surface.getNormal(position.x, position.z, terrainNormal.current)
    else terrainNormal.current.set(0, 1, 0)
    bodyNormal.current
      .lerp(terrainNormal.current, 1 - Math.exp(-(rider.grounded ? 18 : 3) * dt))
      .normalize()

    const speed = velocity.length()
    characterMotionRef.current.bankRoll = bank
    characterMotionRef.current.speed = speed
    if (sprayMotionRef.current) {
      sprayMotionRef.current.speed = speed
      sprayMotionRef.current.bank = bank
      sprayMotionRef.current.heading = heading
      sprayMotionRef.current.velocityX = velocity.x
      sprayMotionRef.current.velocityZ = velocity.z
      sprayMotionRef.current.grounded = rider.grounded && rider.fallen === 0
      sprayMotionRef.current.powder = surface.getPowder(position.x, position.z)
      if (rider.event === 'land') sprayMotionRef.current.burst += (1.1 - rider.landingQuality) * 160
      if (rider.event === 'fall') sprayMotionRef.current.burst += 260
    }
    const carvingIntensity = speed > 0.5 && rider.grounded
      ? THREE.MathUtils.clamp((speed / 34) * (0.35 + Math.abs(bank) * 1.75), 0, 1)
      : 0
    const telemetry: SurferTelemetry = {
      speed,
      carvingIntensity,
      isCasting: activeSpellCasting,
    }
    if (shouldEmitTelemetry(lastTelemetry.current, telemetry, now, lastTelemetryTime.current)) {
      lastTelemetry.current = telemetry
      lastTelemetryTime.current = now
      onTelemetry?.(telemetry)
    }

    // ─── 3. CHARACTER MESH PLACEMENT & LEANING ───
    if (characterGroupRef.current) {
      characterGroupRef.current.position.copy(position)
      characterGroupRef.current.position.y += 0.1
      characterGroupRef.current.visible = rider.fallen === 0
      orientToSurface(
        heading,
        bodyNormal.current,
        characterGroupRef.current.quaternion,
      )
    }

    if (boardGroupRef.current) {
      boardGroupRef.current.rotation.z = bank
    }

    // ─── 4. INDEPENDENT SPELL AIMING & RAY CASTING ───
    if (session !== undefined && rightController?.object) {
      castOrigin.current.copy(position).addScaledVector(bodyNormal.current, 1.35)
      rightController.object.getWorldDirection(controllerDirection.current).negate()
      resolveTerrainAim(
        castOrigin.current,
        controllerDirection.current,
        moveDir,
        deformationField.getHeight,
        aimTargetPos.current,
      )
    } else {
      raycaster.setFromCamera(pointer, camera)
      // Normal is already world up; only the plane's distance changes per frame.
      scratch.groundPlane.constant = -position.y
      const hit = scratch.planeHit
      if (raycaster.ray.intersectPlane(scratch.groundPlane, hit)) {
        aimTargetPos.current.copy(hit)
        aimTargetPos.current.y = deformationField.getHeight(hit.x, hit.z) + 0.05
      } else {
        aimTargetPos.current.copy(position).addScaledVector(moveDir, 6.0)
        aimTargetPos.current.y = deformationField.getHeight(
          aimTargetPos.current.x,
          aimTargetPos.current.z,
        ) + 0.05
      }
    }

    if (aimReticleRef.current) {
      aimReticleRef.current.position.copy(aimTargetPos.current)
    }

    // ─── 5. CARVING & SPELL CASTING LOGIC ───
    if (brushRef.current) {
      if (activeSpellCasting) {
        const mult = activeSpell.castMultiplier
        brushRef.current.pos.set(
          aimTargetPos.current.x,
          aimTargetPos.current.z,
          activeSpell.brushRadius * (1.0 + speed * 0.01)
        )
        brushRef.current.depth = activeSpell.brushDepth * mult
        brushRef.current.berm = activeSpell.brushBerm * mult
        brushRef.current.ice = activeSpell.brushIce * mult
        brushRef.current.wetness = activeSpell.brushWetness * mult
        brushRef.current.affectsRide = true
        brushRef.current.maxDepression = 1
        brushRef.current.maxBerm = 1

        // Trigger VR Controller Haptics while casting
        if (rightGamepad && now - lastHapticTime.current >= 60) {
          const actuators = rightGamepad.hapticActuators
          if (actuators?.[0]) {
            lastHapticTime.current = now
            void actuators[0].pulse(0.35, 35)
          }
        }
      } else if (speed > 0.5 && rider.grounded) {
        brushRef.current.pos.set(
          position.x - moveDir.x * CARVE_TRAIL_OFFSET,
          position.z - moveDir.z * CARVE_TRAIL_OFFSET,
          Math.max(CARVE_MIN_RADIUS, 0.45 + speed * 0.015),
        )
        brushRef.current.depth = 0.35 * (0.6 + speed * 0.02)
        brushRef.current.berm = 0.6 * (0.6 + Math.abs(bank) * 2.0)
        // Packed, not frozen: any ice here accumulates into a glassy blue trail.
        brushRef.current.ice = 0
        brushRef.current.wetness = 0.0
        brushRef.current.affectsRide = false
        brushRef.current.maxDepression = CARVE_MAX_DEPRESSION
        brushRef.current.maxBerm = CARVE_MAX_BERM
      } else {
        brushRef.current.depth = 0
        brushRef.current.berm = 0
        brushRef.current.ice = 0
        brushRef.current.wetness = 0
        brushRef.current.affectsRide = false
      }
    }

    // ─── 6. HORIZON-STABLE CHASE CAMERA FOLLOW ───
    // In the air the view eases back and follows height gently: the horizon stays
    // level and a jump never yanks the viewer upward.
    const airborne = !rider.grounded
    cameraPull.current += ((airborne ? 1.5 : 0) - cameraPull.current) * (1 - Math.exp(-3 * dt))
    cameraHeight.current += (position.y - cameraHeight.current)
      * (1 - Math.exp(-(airborne ? 4 : 12) * dt))
    const camDist = 6.5 + speed * 0.06 + cameraPull.current
    const camHeight = 3.3 + speed * 0.02
    const camOffset = scratch.camOffset.set(
      -Math.sin(heading) * camDist,
      0,
      -Math.cos(heading) * camDist,
    )
    const targetCamPos = scratch.targetCamPos.copy(position).add(camOffset)
    // Stay above the snow behind the rider, so a canyon wall never hides them.
    targetCamPos.y = Math.max(
      cameraHeight.current + camHeight,
      deformationField.getHeight(targetCamPos.x, targetCamPos.z) + 1.2,
    )

    const camDamp = 1.0 - Math.exp(-8.0 * dt)

    if (session !== undefined) {
      xrOriginPos.current.lerp(targetCamPos, camDamp)
      const targetXrYaw = getXrChaseYaw(heading)
      xrOriginYaw.current += (targetXrYaw - xrOriginYaw.current) * camDamp
      if (xrOriginRef.current) {
        xrOriginRef.current.position.copy(xrOriginPos.current)
        xrOriginRef.current.rotation.y = xrOriginYaw.current
      }
    } else if (followCamera && speed > 0.2) {
      camera.position.lerp(targetCamPos, camDamp)
      // Aim past the rider so the run ahead and the peaks share the frame.
      camera.lookAt(
        position.x + moveDir.x * 5,
        cameraHeight.current + 1.5,
        position.z + moveDir.z * 5,
      )
    }
  })

  return (
    <>
      {/* 3rd-Person Horizon-Stable VR Camera Origin Tracking */}
      {session !== undefined && (
        <XROrigin
          ref={xrOriginRef}
          position={[0, 3, 6]}
          rotation={[0, getXrChaseYaw(0), 0]}
        />
      )}

      {/* Camera-following whiteout covers the return to the top in desktop and XR. */}
      <mesh
        ref={transitionVeilRef}
        frustumCulled={false}
        renderOrder={10000}
        visible={false}
      >
        <sphereGeometry args={[0.35, 16, 12]} />
        <meshBasicMaterial
          ref={transitionVeilMaterialRef}
          color="#dff5ff"
          side={THREE.BackSide}
          transparent
          opacity={0}
          depthTest={false}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      {/* Independent Spell Aim Reticle & Targeted Caster Light */}
      <group ref={aimReticleRef} position={[0, 0.1, 0]}>
        <pointLight color={activeSpell.color} intensity={5.0} distance={8} decay={2} position={[0, 0.6, 0]} />

        {/* Aim Target Ring */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0]}>
          <ringGeometry args={[activeSpell.brushRadius * 0.7, activeSpell.brushRadius * 1.3, 32]} />
          <meshBasicMaterial color={activeSpell.color} transparent opacity={0.25} side={THREE.DoubleSide} />
        </mesh>

        {/* Aim Crystal Marker */}
        <mesh position={[0, 0.4, 0]}>
          <octahedronGeometry args={[0.2, 0]} />
          <meshStandardMaterial
            color={activeSpell.color}
            emissive={activeSpell.color}
            emissiveIntensity={3.0}
          />
        </mesh>
      </group>

      <group ref={characterGroupRef} position={[0, 0, 0]}>
        {/* Dynamic Carving Light under the board */}
        <pointLight color={activeSpell.color} intensity={3.0} distance={6} decay={2} position={[0, 0.4, 0]} />

        {/*
          Contact shadow. Sits in the character group rather than the board
          group so it stays flat on the snow instead of banking into turns.
        */}
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, 0.04, 0]}
          material={contactShadowMaterial}
          renderOrder={1}
        >
          <planeGeometry args={[2.0, 3.4]} />
        </mesh>

        <group ref={boardGroupRef}>
          {/* 1980's Ski Penguin 3D Player Character */}
          <SkiPenguinCharacter
            spellColor={activeSpell.color}
            motionRef={characterMotionRef}
          />
        </group>
      </group>
    </>
  )
}
