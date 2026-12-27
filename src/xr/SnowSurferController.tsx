import { useFrame, useThree } from '@react-three/fiber'
import { useXR, useXRInputSourceState, XROrigin } from '@react-three/xr'
import { useCallback, useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { type GameWorld, resetRun } from '../game/gameWorld'
import type { Run } from '../levels/run'
import { placeOf } from '../levels/spots'
import { POWERS, type Power } from '../powers/powers'
import type { SprayMotion } from '../environment/SnowSpray'
import type { BrushState } from '../snow/SnowTerrain'
import type { Character } from '../character/characters'
import { RiderCharacter, type CharacterMotion } from '../character/RiderCharacter'
import {
  CARVE_MAX_BERM,
  CARVE_MAX_DEPRESSION,
  CARVE_MIN_RADIUS,
  CARVE_TRAIL_OFFSET,
} from '../snow/brushCaps'
import { COURSE, gullyCentre } from '../course/courseProfile'
import { createRunCycle, stepRunCycle } from '../course/runCycle'
import { installTestHook } from '../ui/testHook'
import {
  choosePower,
  createPowerChoice,
  createMovementKeyState,
  resetMovementKeys,
  sampleQuestInput,
  shouldEmitTelemetry,
  takeJump,
  updateMovementKey,
  type SurferTelemetry,
} from './inputState'
import { uprightPitch } from '../character/riderPose'
import { CastAura } from '../powers/CastAura'
import { stepLove } from '../penguins/love'
import { stepChase } from '../monster/chase'
import { createRumble, stepRumble } from '../monster/rumble'
import { stepRollers } from '../scenery/rollers'
import { stepTricks } from '../tricks/tricks'
import { clearSightHeight, createView, getXrChaseYaw, stepBlink } from './chaseCamera'
import { type ComfortId, stepComfortView } from './comfort'
import { createContactShadowMaterial } from './contactShadowMaterial'
import { resolveTerrainAim } from './terrainAim'
import { placeRider, stepRider, type RiderInput } from '../ride/riderMotion'
import { createBoardPose, stepBoardPose } from '../ride/boardPose'
import { orientToSurface } from './surfaceOrientation'

interface SnowSurferControllerProps {
  readonly world: GameWorld
  /** What is shown on the rider, and what is chosen as of this instant. */
  readonly power: Power
  readonly powerRef: React.RefObject<Power>
  readonly onSelectPower?: (power: Power) => void
  readonly brushRef: React.RefObject<BrushState>
  readonly followCamera?: boolean
  readonly desktopCasting?: boolean
  readonly onVrCastingChange?: (casting: boolean) => void
  readonly onTelemetry?: (telemetry: SurferTelemetry) => void
  readonly riderPositionRef: React.RefObject<THREE.Vector3>
  readonly sprayMotionRef: React.RefObject<SprayMotion>
  /** Each new value starts a run from the top. */
  readonly run: Run
  /** False while a menu is open: the hands are busy. */
  readonly playing: boolean
  readonly learned: readonly boolean[]
  readonly character: Character
  readonly comfort: ComfortId
  readonly onRunOver?: () => void
  readonly onMenu?: () => void
}

/** Height of the penguin's middle, which flips turn about. */
const TRICK_PIVOT = 0.85

export function SnowSurferController({
  world,
  power,
  powerRef,
  onSelectPower,
  brushRef,
  followCamera = true,
  desktopCasting = false,
  onVrCastingChange,
  onTelemetry,
  riderPositionRef,
  sprayMotionRef,
  run,
  playing,
  learned,
  character,
  comfort,
  onRunOver,
  onMenu,
}: SnowSurferControllerProps) {
  const { camera, pointer, raycaster } = useThree()
  const session = useXR((state) => state.session)

  // XR Controller inputs
  const leftController = useXRInputSourceState('controller', 'left')
  const rightController = useXRInputSourceState('controller', 'right')

  // Character Physics State
  const { surface, rider, snow, ribbon, caster, tricks, aim, flock, love } = world
  const riderInput = useRef<RiderInput>({ turn: 0, forward: 0, boost: false, brake: 0 })
  const runCycle = useRef(createRunCycle())
  /** How the board is drawn: lying across the snow, levelling out in the air. */
  const boardPose = useRef(createBoardPose())
  const boardY = useRef(0)
  const boardGround = useCallback((x: number, z: number) => surface.getHeight(x, z, boardY.current), [surface])
  const powderSink = useRef(0)
  const cameraPull = useRef(0)
  const cameraHeight = useRef(0)

  const castOrigin = useRef(new THREE.Vector3())
  const controllerDirection = useRef(new THREE.Vector3())

  // VR 3rd-Person Origin Tracking
  const xrOriginPos = useRef<THREE.Vector3>(new THREE.Vector3(0, 5, 8))
  const xrView = useRef(createView())
  const blink = useRef(0)

  const jumpHeld = useRef(false)
  const rumbling = useRef(createRumble())
  const menuHeld = useRef(false)
  const spentPull = useRef(false)
  const powerChoice = useRef(createPowerChoice())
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
  const characterMotionRef = useRef<CharacterMotion>({
    bankRoll: 0, speed: 0, pitch: 0, airborne: false, bracing: false, casting: false, flips: 0, spins: 0, landed: 0,
  })
  const contactShadowMaterial = useMemo(() => createContactShadowMaterial(), [])

  useEffect(() => () => contactShadowMaterial.dispose(), [contactShadowMaterial])
  const boardGroupRef = useRef<THREE.Group>(null)
  const trickGroupRef = useRef<THREE.Group>(null)
  const xrOriginRef = useRef<THREE.Group>(null)
  const contactShadowRef = useRef<THREE.Mesh>(null)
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
    xrView.current.yaw = 0
    xrView.current.rate = 0
    xrView.current.closing = false
    if (session === undefined) {
      camera.position.copy(xrOriginPos.current)
      camera.lookAt(x, rider.position.y + 1.5, z + 5)
    }
  }, [camera, rider, session, sprayMotionRef, surface])

  const moveRiderRef = useRef(moveRiderTo)
  moveRiderRef.current = moveRiderTo
  useEffect(() => {
    if (run.count === 0) return
    resetRun(world, run.level)
    runCycle.current = createRunCycle()
    const { x, z } = run.from ? placeOf(run.from) : { x: 0, z: 0 }
    moveRiderRef.current(x, z)
  }, [run, world])
  // After the rider is put in place, or a test could move them first and have it undone.
  useEffect(() => installTestHook({ level: () => ({ level: run.level, playing }) }), [playing, run])

  useEffect(() => installTestHook({
    teleport: moveRiderTo,
    rider: () => ({
      position: rider.position.toArray(),
      speed: rider.velocity.length(),
      heading: rider.heading,
      grounded: rider.grounded,
    }),
    lineAt: gullyCentre,
    view: () => ({ yaw: xrView.current.yaw, veil: xrView.current.veil, position: xrOriginPos.current.toArray() }),
    love: () => love.level,
  }), [love, moveRiderTo, rider])

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05)

    // ─── 1. XR CONTROLLER INPUT SAMPLING ───
    let turnInput = 0
    let forwardInput = 0
    let boostInput = keys.current.boost
    const leftGamepad = leftController?.inputSource?.gamepad as Gamepad | undefined
    const rightGamepad = rightController?.inputSource?.gamepad as Gamepad | undefined
    const questInput = sampleQuestInput(leftGamepad, rightGamepad)
    if (questInput.menu && !menuHeld.current) onMenu?.()
    menuHeld.current = questInput.menu
    turnInput = questInput.turn
    forwardInput = questInput.forward
    boostInput ||= questInput.boost

    const now = performance.now()
    const chosen = POWERS[choosePower(powerChoice.current, rightGamepad, POWERS.indexOf(powerRef.current), learned)]
    if (playing && chosen !== powerRef.current) {
      onSelectPower?.(chosen)
      void rightGamepad?.hapticActuators?.[0]?.pulse(0.3, 25)
    }

    // Combine desktop & VR steering
    if (keys.current.left) turnInput = 1.0
    if (keys.current.right) turnInput = -1.0
    if (keys.current.forward) forwardInput = 1.0
    if (keys.current.backward) forwardInput = -0.5

    // The run ends at the village: coast to a stop.
    const jumped = takeJump(keys.current) || (questInput.jump && !jumpHeld.current)
    jumpHeld.current = questInput.jump
    const jump = playing && jumped
    if (!playing) {
      turnInput = 0
      forwardInput = 0
      boostInput = false
    }
    const finished = rider.position.z >= COURSE.finishZ
    if (finished) forwardInput = 0

    // A pull that chose something in the menu is not a cast until it is let go.
    if (!questInput.casting) spentPull.current = false
    else if (!playing) spentPull.current = true
    const vrCasting = playing && questInput.casting && !spentPull.current
    if (vrCasting !== lastVrCasting.current) {
      lastVrCasting.current = vrCasting
      onVrCastingChange?.(vrCasting)
    }
    const isCasting = vrCasting || (playing && desktopCasting)

    // ─── 2. RIDING ───
    const input = riderInput.current
    input.turn = turnInput
    input.forward = forwardInput
    input.boost = boostInput
    input.brake = finished || !playing ? 3 : 0
    input.jump = jump
    input.spring = character.spring
    input.pace = character.pace
    input.glide = character.glide
    world.caster.muscle = character.muscle ?? 1
    stepLove(love, flock.following, dt)
    input.love = love.level
    ribbon.step(dt)
    stepRider(rider, input, surface, dt)
    const bumps = world.rollers.bumps
    stepRollers(world, dt)
    if (playing) stepChase(world, dt)
    const rumble = stepRumble(rumbling.current, world.chase, dt)
    if (rumble > 0) for (const pad of [leftGamepad, rightGamepad]) void pad?.hapticActuators?.[0]?.pulse(rumble, 90)
    if (world.rollers.bumps > bumps) void leftGamepad?.hapticActuators?.[0]?.pulse(1, 160)
    stepTricks(tricks, rider, playing && (questInput.flip || keys.current.boost), playing && (questInput.spin || keys.current.spin), dt)
    if (tricks.landedFlips + tricks.landedSpins > 0) void leftGamepad?.hapticActuators?.[0]?.pulse(0.8, 120)
    const { position, velocity, heading, bank } = rider
    if (rider.event === 'respawn') moveRiderTo(position.x, position.z)

    // Rest at the village, then start again from the top behind a fade.
    stepRunCycle(runCycle.current, dt, position.z, boostInput)
    if (runCycle.current.restartNow) {
      ribbon.clear()
      caster.release()
      moveRiderTo(0, 0)
      onRunOver?.()
    }
    blink.current = stepBlink(blink.current, rider.fallen, dt)
    const veil = Math.max(runCycle.current.opacity, blink.current, session === undefined ? 0 : xrView.current.veil)
    if (transitionVeilMaterialRef.current) {
      transitionVeilMaterialRef.current.opacity = veil
    }
    if (transitionVeilRef.current) {
      transitionVeilRef.current.visible = veil > 0
      camera.getWorldPosition(transitionVeilRef.current.position)
    }

    riderPositionRef.current?.copy(position)
    const moveDir = scratch.moveDir.set(Math.sin(heading), 0, Math.cos(heading))

    const powder = rider.grounded
      ? surface.getPowder(position.x, position.z) * (1 - surface.getIce(position.x, position.z, position.y))
      : 0
    boardY.current = position.y
    stepBoardPose(
      boardPose.current, boardGround, position.x, position.y, position.z,
      heading, rider.grounded, powder, dt,
    )

    const speed = velocity.length()
    characterMotionRef.current.bankRoll = bank
    characterMotionRef.current.speed = speed
    characterMotionRef.current.pitch = uprightPitch(boardPose.current.normal, heading)
    const groundY = surface.getHeight(position.x, position.z, position.y)
    const motion = characterMotionRef.current
    // Set just before touching down, so the board is back underfoot in time.
    motion.bracing = !rider.grounded && velocity.y < 0 && position.y - groundY < -velocity.y * 0.3
    // A ripple in the snow is not a jump.
    motion.airborne = !rider.grounded && rider.airTime > 0.12
    motion.casting = isCasting
    motion.flips = Math.round(tricks.flipGoal / (Math.PI * 2))
    motion.spins = Math.round(tricks.spinGoal / (Math.PI * 2))
    motion.landed += tricks.landedFlips + tricks.landedSpins
    // Deep powder swallows the board unless ice holds it up.
    powderSink.current += (powder * 0.22 - powderSink.current) * (1 - Math.exp(-6 * dt))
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
      isCasting,
    }
    if (shouldEmitTelemetry(lastTelemetry.current, telemetry, now, lastTelemetryTime.current)) {
      lastTelemetry.current = telemetry
      lastTelemetryTime.current = now
      onTelemetry?.(telemetry)
    }

    // ─── 3. CHARACTER MESH PLACEMENT & LEANING ───
    if (characterGroupRef.current) {
      characterGroupRef.current.position.copy(position)
      characterGroupRef.current.position.y += 0.1 + boardPose.current.lift - powderSink.current
      characterGroupRef.current.visible = rider.fallen === 0
      orientToSurface(
        heading,
        boardPose.current.normal,
        characterGroupRef.current.quaternion,
      )
    }

    // Stays on the snow below during a jump, which is how you judge the landing.
    if (contactShadowRef.current) contactShadowRef.current.position.y = groundY - position.y - 0.06

    if (boardGroupRef.current) {
      boardGroupRef.current.rotation.z = bank
    }
    // Only the penguin and board turn over, never the view.
    trickGroupRef.current?.rotation.set(-tricks.flip, tricks.spin, 0, 'YXZ')

    // ─── 4. AIMING & RAY CASTING ───
    if (session !== undefined && rightController?.object) {
      castOrigin.current.copy(position).addScaledVector(boardPose.current.normal, 1.35)
      rightController.object.getWorldDirection(controllerDirection.current).negate()
      resolveTerrainAim(
        castOrigin.current,
        controllerDirection.current,
        moveDir,
        snow.getHeight,
        aim,
      )
    } else {
      raycaster.setFromCamera(pointer, camera)
      // Normal is already world up; only the plane's distance changes per frame.
      scratch.groundPlane.constant = -position.y
      const hit = scratch.planeHit
      if (raycaster.ray.intersectPlane(scratch.groundPlane, hit)) {
        aim.copy(hit)
        aim.y = snow.getHeight(hit.x, hit.z) + 0.05
      } else {
        aim.copy(position).addScaledVector(moveDir, 6.0)
        aim.y = snow.getHeight(
          aim.x,
          aim.z,
        ) + 0.05
      }
    }

    // ─── 5. THE BOARD'S TRAIL ───
    if (brushRef.current) {
      if (speed > 0.5 && rider.grounded) {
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
    // In a headset the view turns on its own terms, never with the board.
    const jumpedView = session !== undefined && stepComfortView(xrView.current, heading, playing, comfort, dt)
    const facing = session === undefined ? heading : xrView.current.yaw
    const camOffset = scratch.camOffset.set(
      -Math.sin(facing) * camDist,
      0,
      -Math.cos(facing) * camDist,
    )
    const targetCamPos = scratch.targetCamPos.copy(position).add(camOffset)
    // High enough to see over a canyon wall or a channel's bank.
    targetCamPos.y = clearSightHeight(
      position,
      targetCamPos.x,
      cameraHeight.current + camHeight,
      targetCamPos.z,
      snow.getHeight,
    )

    const camDamp = 1.0 - Math.exp(-8.0 * dt)

    if (session !== undefined) {
      xrOriginPos.current.lerp(targetCamPos, jumpedView ? 1 : camDamp)
      if (xrOriginRef.current) {
        xrOriginRef.current.position.copy(xrOriginPos.current)
        xrOriginRef.current.rotation.y = getXrChaseYaw(xrView.current.yaw)
      }
    } else if (followCamera) {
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

      <group ref={characterGroupRef} position={[0, 0, 0]}>
        {/* Dynamic Carving Light under the board */}
        <pointLight color={power.color} intensity={3.0} distance={6} decay={2} position={[0, 0.4, 0]} />

        {/*
          Contact shadow. Sits in the character group rather than the board
          group so it stays flat on the snow instead of banking into turns.
        */}
        <mesh
          ref={contactShadowRef}
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, 0.04, 0]}
          material={contactShadowMaterial}
          renderOrder={1}
        >
          <planeGeometry args={[2.0, 3.4]} />
        </mesh>

        <group ref={trickGroupRef} position={[0, TRICK_PIVOT, 0]}>
          <group ref={boardGroupRef} position={[0, -TRICK_PIVOT, 0]}>
          <RiderCharacter
            spellColor={power.color}
            motionRef={characterMotionRef}
            character={character}
          />
          <CastAura world={world} />
        </group>
        </group>
      </group>
    </>
  )
}
