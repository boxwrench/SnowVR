import { OrbitControls } from '@react-three/drei'
import { Canvas } from '@react-three/fiber'
import { XR } from '@react-three/xr'
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import * as THREE from 'three'

import { GameAudio } from './audio/GameAudio'
import { CalloutSign } from './callouts/CalloutSign'
import { PraiseBurst } from './callouts/PraiseBurst'
import { Atmosphere } from './environment/Atmosphere'
import { EXPOSURE } from './environment/atmosphereConfig'
import { DistantMountains } from './environment/DistantMountains'
import { FallingSnowParticles } from './environment/FallingSnowParticles'
import { FarTerrain } from './environment/FarTerrain'
import { Spindrift } from './environment/Spindrift'
import { SnowSpray, type SprayMotion } from './environment/SnowSpray'
import { createGameWorld } from './game/gameWorld'
import { DEV, SHOW_PANEL, TESTING, useGameFlow } from './game/useGameFlow'
import { SnowLabBadge } from './lab/SnowLabBadge'
import { SnowLabBench } from './lab/SnowLabBench'
import { SnowMonster } from './monster/SnowMonster'
import { MenuPanel } from './menu/MenuPanel'
import { MenuScreen } from './menu/MenuScreen'
import { LoveTrail } from './penguins/LoveTrail'
import { Penguins } from './penguins/Penguins'
import { DesktopHand } from './powers/desktopHand'
import { PowerCaster } from './powers/PowerCaster'
import { POWERS, type Power } from './powers/powers'
import { WallBoulders } from './scenery/WallBoulders'
import { SnowChunks } from './powers/SnowChunks'
import { QuestBar } from './quests/QuestBar'
import { TapeArrow } from './quests/TapeArrow'
import { QuestKeeper } from './quests/QuestKeeper'
import { ContextLossGuard } from './rendering/ContextLossGuard'
import {
  createContextLossState,
  markContextLost,
  markContextRestored,
} from './rendering/contextLoss'
import { Animals } from './scenery/Animals'
import { Scenery } from './scenery/Scenery'
import { createIdleBrush, SnowTerrain, type BrushState } from './snow/SnowTerrain'
import { IceRibbonMesh } from './ride/IceRibbonMesh'
import { DevOverlay } from './ui/DevOverlay'
import { PowerBar } from './ui/PowerBar'
import { isCastingCode, updateCastingKeys, type SurferTelemetry } from './xr/inputState'
import { publishPerformanceStats } from './xr/performanceStats'
import { SnowSurferController } from './xr/SnowSurferController'
import { xrStore } from './xr/store'
import { XRPerformanceMonitor } from './xr/XRPerformanceMonitor'
import { XRStatusPanel } from './xr/XRStatusPanel'

const CAMERA_CONFIG = {
  position: [0, 10, 18] as [number, number, number],
  fov: 50,
  far: 2500,
}
const RENDERER_CONFIG = {
  antialias: true,
  alpha: false,
  toneMapping: THREE.ACESFilmicToneMapping,
  // Rebalanced after the terrain shader started tone mapping correctly in
  // v0.2. At 1.15 sunlit snow sat in the flat top of the ACES curve and every
  // shading difference — including carved deformation — compressed to white.
  toneMappingExposure: EXPOSURE,
}
const PIXEL_RATIO_RANGE: [number, number] = [1, 1.25]

export function App() {
  const [power, showPower] = useState<Power>(POWERS[0])
  // Casting reads the ref, so a switch counts at once and not after a re-render.
  const powerRef = useRef<Power>(POWERS[0])
  const setPower = useCallback((chosen: Power) => {
    if (!learnedRef.current[POWERS.indexOf(chosen)]) return
    powerRef.current = chosen
    showPower(chosen)
  }, [])
  const [desktopCasting, setDesktopCasting] = useState(false)
  const [vrCasting, setVrCasting] = useState(false)
  const [isOrbiting, setIsOrbiting] = useState(false)
  const [telemetry, setTelemetry] = useState<SurferTelemetry>({
    speed: 0,
    carvingIntensity: 0,
    isCasting: false,
  })
  const [entryError, setEntryError] = useState<string | null>(null)
  const [contextLoss, setContextLoss] = useState(createContextLossState())
  const castingKeysRef = useRef(new Set<string>())
  const mouseCastingRef = useRef(false)
  const sprayMotionRef = useRef<SprayMotion>({
    speed: 0,
    bank: 0,
    heading: 0,
    velocityX: 0,
    velocityZ: 0,
    grounded: true,
    powder: 0,
    burst: 0,
    loops: 0,
  })
  const riderPositionRef = useRef(new THREE.Vector3())
  const isCasting = desktopCasting || vrCasting

  const inVr = useSyncExternalStore(xrStore.subscribe, () => xrStore.getState().session !== undefined)
  const teach = useCallback((first: Power) => {
    powerRef.current = first
    showPower(first)
  }, [])
  const { menu, numbers, comfort, character, run, course, playing, learned, act, toggleMenu, keepStar, runOver } = useGameFlow(teach)
  const learnedRef = useRef(learned)
  learnedRef.current = learned
  const world = useMemo(createGameWorld, [])
  const hand = useMemo(() => new DesktopHand(), [])

  // Single mutable BrushState ref to prevent per-frame React re-renders!
  const brushRef = useRef<BrushState>(createIdleBrush())

  // Dev controls state
  const [windDecay, setWindDecay] = useState(0.15)
  const [glintScale, setGlintScale] = useState(85.0)
  const [glintIntensity, setGlintIntensity] = useState(2.5)

  const handleContextLost = useCallback(() => {
    setContextLoss(markContextLost)
  }, [])
  const handleContextRestored = useCallback(() => {
    setContextLoss(markContextRestored)
  }, [])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return
      }

      const chosen = POWERS.find(({ key }) => e.code === `Digit${key}`)
      if (chosen) setPower(chosen)

      if (e.code === 'Escape' && !e.repeat) toggleMenu()
      if (e.code === 'KeyC') {
        setIsOrbiting((prev) => !prev)
      }

      if (isCastingCode(e.code) && !e.repeat) hand.press()
      updateCastingKeys(castingKeysRef.current, e.code, true)
      setDesktopCasting(castingKeysRef.current.size > 0 || mouseCastingRef.current)
    }

    const handleKeyUp = (e: KeyboardEvent) => {
      updateCastingKeys(castingKeysRef.current, e.code, false)
      if (castingKeysRef.current.size === 0 && !mouseCastingRef.current) hand.release()
      setDesktopCasting(castingKeysRef.current.size > 0 || mouseCastingRef.current)
    }

    const handleMouseDown = (e: MouseEvent) => {
      // Buttons and panels lie over the canvas and are not part of the world.
      if (e.button === 0 && e.target instanceof HTMLCanvasElement) {
        hand.press(e.clientY)
        mouseCastingRef.current = true
        setDesktopCasting(true)
      }
    }

    const handleMouseUp = (e: MouseEvent) => {
      if (e.button === 0) {
        mouseCastingRef.current = false
        if (castingKeysRef.current.size === 0) hand.release()
        setDesktopCasting(castingKeysRef.current.size > 0)
      }
    }

    const handleMouseMove = (e: MouseEvent) => hand.drag(e.clientY)

    // Keyup and mouseup never arrive once focus is lost, so release explicitly.
    const releaseCasting = () => {
      hand.cancel()
      castingKeysRef.current.clear()
      mouseCastingRef.current = false
      setDesktopCasting(false)
    }

    window.addEventListener('blur', releaseCasting)
    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)
    window.addEventListener('mousedown', handleMouseDown)
    window.addEventListener('mouseup', handleMouseUp)
    window.addEventListener('mousemove', handleMouseMove)

    return () => {
      window.removeEventListener('blur', releaseCasting)
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
      window.removeEventListener('mousedown', handleMouseDown)
      window.removeEventListener('mouseup', handleMouseUp)
      window.removeEventListener('mousemove', handleMouseMove)
    }
  }, [hand, setPower, toggleMenu])

  async function enterVr() {
    setEntryError(null)
    try {
      const session = await xrStore.enterVR()
      if (session === undefined) setEntryError('Immersive VR is not available in this browser.')
    } catch (err) {
      setEntryError(err instanceof Error ? err.message : 'VR session rejected.')
    }
  }

  return (
    <div className="app-container" data-casting={isCasting}>
      {menu && !inVr && <MenuScreen menu={menu} onAct={act} onEnterVr={enterVr} problem={entryError} />}
      {contextLoss.status === 'lost' && (
        <p className="overlay-panel context-lost">Rendering was interrupted. It will resume automatically.</p>
      )}
      {!menu && (
        <QuestBar
          earned={world.quests.earned}
          following={world.flock.following}
          trick={world.quests.trick.words}
          onMenu={toggleMenu}
        />
      )}

      {!menu && DEV && <DevOverlay
        windDecay={windDecay}
        setWindDecay={setWindDecay}
        glintScale={glintScale}
        setGlintScale={setGlintScale}
        glintIntensity={glintIntensity}
        setGlintIntensity={setGlintIntensity}
      />}

      {!menu && TESTING && <SnowLabBadge />}

      {!menu && <PowerBar power={power} learned={learned} onSelect={setPower} />}

      {/* 3D WebXR Canvas */}
      <Canvas
        camera={CAMERA_CONFIG}
        gl={RENDERER_CONFIG}
        dpr={PIXEL_RATIO_RANGE}
        shadows={false}
      >
        <XR store={xrStore}>
          <ContextLossGuard
            onLost={handleContextLost}
            onRestored={handleContextRestored}
          />
          <Atmosphere riderPositionRef={riderPositionRef} />
          <Scenery course={course} />
          <DistantMountains riderPositionRef={riderPositionRef} />
          <FarTerrain deformationField={world.snow} course={course} />
          <FallingSnowParticles count={1200} />

          <SnowTerrain
            key={`terrain-${contextLoss.generation}`}
            brushRef={brushRef}
            windDecay={windDecay}
            glintScale={glintScale}
            glintIntensity={glintIntensity}
            deformationField={world.snow}
            riderPositionRef={riderPositionRef}
            shapes={world.shapes}
            run={run.count}
          />

          <SnowSpray
            riderPositionRef={riderPositionRef}
            motionRef={sprayMotionRef}
            deformationField={world.snow}
            shapes={world.shapes}
          />

          {TESTING && <Spindrift riderPositionRef={riderPositionRef} deformationField={world.snow} />}

          <SnowSurferController
            sprayMotionRef={sprayMotionRef}
            world={world}
            power={power}
            powerRef={powerRef}
            onSelectPower={setPower}
            brushRef={brushRef}
            followCamera={!isOrbiting}
            desktopCasting={desktopCasting}
            onVrCastingChange={setVrCasting}
            onTelemetry={setTelemetry}
            riderPositionRef={riderPositionRef}
            run={run}
            playing={playing}
            learned={learned}
            character={character}
            comfort={comfort}
            onRunOver={runOver}
            onMenu={toggleMenu}
          />

          <Animals world={world} course={course} />
          <Penguins world={world} />
          <QuestKeeper world={world} playing={playing} onStar={keepStar} />
          <TapeArrow world={world} finder={playing && character.finder === true} />
          <LoveTrail world={world} />
          <CalloutSign world={world} signature={character.signature} />
          <PraiseBurst world={world} />
          <PowerCaster world={world} powerRef={powerRef} hand={hand} playing={playing} />
          <SnowChunks world={world} />
          <WallBoulders world={world} />
          <SnowMonster world={world} />
          <GameAudio world={world} speed={telemetry.speed} carving={telemetry.carvingIntensity} />
          <IceRibbonMesh ribbon={world.ribbon} />

          <MenuPanel menu={menu} onAct={act} always={SHOW_PANEL} />

          <XRStatusPanel
            power={power}
            learned={learned}
            quests={world.quests}
            following={world.flock.following}
            hidden={!playing}
            speed={telemetry.speed}
            isCasting={isCasting}
            riderPositionRef={riderPositionRef}
          />

          <XRPerformanceMonitor
            showInHeadset={numbers && playing}
            onStats={publishPerformanceStats}
          />

          {TESTING && <SnowLabBench playing={playing} numbers={numbers} />}

          <OrbitControls enabled={isOrbiting} maxPolarAngle={Math.PI / 2 - 0.02} minDistance={4} maxDistance={60} />
        </XR>
      </Canvas>
    </div>
  )
}
