import { addAfterEffect, addEffect, useFrame, useThree } from '@react-three/fiber'
import { useXR, useXRInputSourceState } from '@react-three/xr'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { installTestHook } from '../ui/testHook'
import { getPerformanceStatsSnapshot, subscribePerformanceStats } from '../xr/performanceStats'
import { GpuTimer } from './gpuTimer'
import { describeSnow, flipSnow, getSnowLab, recordCost, useSnowLab } from './snowLab'

/** Pressing in the right stick, which nothing else uses. */
const STICK = 3
/** Seconds the sign stays after a flip, when the numbers are hidden. */
const LINGER = 2.5

interface SnowLabBenchProps {
  readonly playing: boolean
  /** Keeps the sign in view all the time. */
  readonly numbers: boolean
}

/** Playtest mode: flips between the old snow and the new while riding, and measures both. */
export function SnowLabBench({ playing, numbers }: SnowLabBenchProps) {
  const gl = useThree((state) => state.gl)
  const right = useXRInputSourceState('controller', 'right')
  const held = useRef(false)
  const active = useSnowLab().chosen.length > 0

  useEffect(() => {
    if (!playing || !active) return
    const timer = new GpuTimer(gl.getContext() as WebGL2RenderingContext)
    const stops = [
      addEffect(() => timer.begin()),
      addAfterEffect(() => timer.end()),
      subscribePerformanceStats(() => recordCost(getPerformanceStatsSnapshot().averageFrameMs, timer.take())),
    ]
    return () => {
      stops.forEach((stop) => stop())
      timer.dispose()
    }
  }, [active, gl, playing])

  useEffect(() => {
    if (!playing) return
    const press = (event: KeyboardEvent) => {
      if (event.code === 'KeyB' && !event.repeat) flipSnow()
    }
    window.addEventListener('keydown', press)
    return () => window.removeEventListener('keydown', press)
  }, [playing])

  useEffect(() => installTestHook({ snowLab: getSnowLab }), [])

  useFrame(() => {
    const gamepad = right?.inputSource?.gamepad as Gamepad | undefined
    const pressed = Boolean(gamepad?.buttons[STICK]?.pressed)
    if (pressed && !held.current && playing) flipSnow()
    held.current = pressed
  })

  return playing && active ? <Sign always={numbers} /> : null
}

/** Says in the headset which snow is in view. */
function Sign({ always }: { readonly always: boolean }) {
  const session = useXR((state) => state.session)
  const camera = useThree((state) => state.camera)
  const lab = useSnowLab()
  const meshRef = useRef<THREE.Mesh>(null)
  const left = useRef(LINGER)
  const offset = useMemo(() => new THREE.Vector3(), [])
  const { canvas, texture } = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 1024
    canvas.height = 128
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.generateMipmaps = false
    texture.minFilter = THREE.LinearFilter
    return { canvas, texture }
  }, [])
  useEffect(() => () => texture.dispose(), [texture])
  useEffect(() => {
    left.current = LINGER
  }, [lab.showing])
  useEffect(() => {
    const pen = canvas.getContext('2d')
    if (!pen || !session) return
    const words = describeSnow(lab)
    pen.fillStyle = '#1a0b45'
    pen.fillRect(0, 0, 1024, 128)
    pen.font = '600 28px system-ui, sans-serif'
    pen.textBaseline = 'middle'
    for (const [line, y, lit] of [[words.before, 34, !lab.showing], [words.after, 94, lab.showing]] as const) {
      pen.fillStyle = lit ? '#ffe45c' : '#8f7ae0'
      pen.fillText(`${lit ? '▶' : '   '} ${line}`, 24, y, 976)
    }
    texture.needsUpdate = true
  }, [canvas, lab, session, texture])

  useFrame((_, delta) => {
    const mesh = meshRef.current
    if (!mesh) return
    left.current -= delta
    mesh.visible = always || left.current > 0
    camera.getWorldPosition(mesh.position)
    camera.getWorldQuaternion(mesh.quaternion)
    mesh.position.add(offset.set(0, -0.49, -1.25).applyQuaternion(mesh.quaternion))
  })

  if (!session) return null
  return (
    <mesh ref={meshRef} frustumCulled={false} renderOrder={9500}>
      <planeGeometry args={[1.3, 0.1625]} />
      <meshBasicMaterial map={texture} transparent depthTest={false} depthWrite={false} toneMapped={false} fog={false} />
    </mesh>
  )
}
