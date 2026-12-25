import { type ThreeEvent, useFrame, useThree } from '@react-three/fiber'
import { useXR } from '@react-three/xr'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { CALLOUT_FONT } from '../callouts/calloutSheet'
import { CHARACTERS } from '../character/characters'
import { LEVELS } from '../levels/levels'
import { drawPanel } from './drawPanel'
import type { MenuAction, MenuState } from './menu'
import { buttonAt, layoutPanel, PANEL_HEIGHT, PANEL_WIDTH, type PanelButton } from './panelLayout'

const WIDTH = 3.4
const AWAY = 2.9
/** Above the floor of the player's room. */
const EYE = 1.45
const FILES = ['hero.jpg', ...LEVELS.map(({ id }) => `${id}.jpg`), ...CHARACTERS.flatMap(({ id, model, stars }) => [stars > 0 && `${id}.webp`, model && `${id}-lit.webp`]).filter((file) => typeof file === 'string')]

/** Pictures arrive one by one; each arrival asks for the panel to be drawn again. */
function usePictures(wanted: boolean) {
  const [pictures, setPictures] = useState<ReadonlyMap<string, HTMLImageElement>>(new Map())
  useEffect(() => {
    if (!wanted) return
    let gone = false
    for (const file of FILES) {
      const image = new Image()
      image.onload = () => {
        if (!gone) setPictures((have) => new Map(have).set(file, image))
      }
      image.src = `${import.meta.env.BASE_URL}title/${file}`
    }
    return () => {
      gone = true
    }
  }, [wanted])
  return pictures
}

interface MenuPanelProps {
  /** Null while riding. */
  readonly menu: MenuState | null
  readonly onAct: (action: MenuAction) => void
  /** Shows it without a headset, for tests. */
  readonly always: boolean
}

/** The menu, floating in front of a player in a headset. Point and pull the trigger. */
export function MenuPanel({ menu, onAct, always }: MenuPanelProps) {
  const session = useXR((state) => state.session)
  const origin = useXR((state) => state.origin)
  const camera = useThree((state) => state.camera)
  const wanted = session !== undefined || always
  const pictures = usePictures(wanted)
  const groupRef = useRef<THREE.Group>(null)
  const dotRef = useRef<THREE.Mesh>(null)
  const [pointed, setPointed] = useState<PanelButton | null>(null)
  const [lettered, setLettered] = useState(false)
  const buttons = useMemo(() => (menu ? layoutPanel(menu) : []), [menu])
  const { canvas, texture } = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = PANEL_WIDTH
    canvas.height = PANEL_HEIGHT
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.generateMipmaps = false
    texture.minFilter = THREE.LinearFilter
    return { canvas, texture }
  }, [])
  useEffect(() => () => texture.dispose(), [texture])
  useEffect(() => {
    document.fonts?.load(`100px ${CALLOUT_FONT}`).then(() => setLettered(true)).catch(() => {})
  }, [])
  useEffect(() => setPointed(null), [buttons])
  useEffect(() => {
    if (!menu || !wanted) return
    drawPanel(canvas, menu, buttons, pointed, pictures)
    texture.needsUpdate = true
  }, [buttons, canvas, lettered, menu, pictures, pointed, texture, wanted])

  const scratch = useMemo(() => new THREE.Vector3(), [])
  useFrame(() => {
    const group = groupRef.current
    if (!group) return
    if (session !== undefined && origin) {
      // Fixed in the room, straight ahead, however the rider coasts.
      origin.updateWorldMatrix(true, false)
      group.position.set(0, EYE, -AWAY).applyMatrix4(origin.matrixWorld)
      origin.getWorldQuaternion(group.quaternion)
    } else {
      camera.getWorldDirection(scratch)
      group.position.copy(camera.position).addScaledVector(scratch, AWAY)
      group.quaternion.copy(camera.quaternion)
    }
  })

  if (!menu || !wanted) return null

  const find = ({ uv }: ThreeEvent<PointerEvent>) =>
    (uv ? buttonAt(buttons, uv.x * PANEL_WIDTH, (1 - uv.y) * PANEL_HEIGHT) : null)
  const move = (event: ThreeEvent<PointerEvent>) => {
    setPointed(find(event))
    if (event.uv && dotRef.current) {
      dotRef.current.visible = true
      dotRef.current.position.set((event.uv.x - 0.5) * WIDTH, (event.uv.y - 0.5) * WIDTH * (PANEL_HEIGHT / PANEL_WIDTH), 0.01)
    }
  }
  const leave = () => {
    setPointed(null)
    if (dotRef.current) dotRef.current.visible = false
  }
  // On the pull, like the powers. A click would ignore a trigger held for more than a moment.
  const press = (event: ThreeEvent<PointerEvent>) => {
    const action = menu.loading ? null : find(event)?.action
    if (action) onAct(action)
  }

  return (
    <group ref={groupRef}>
      <mesh renderOrder={9500} onPointerMove={move} onPointerLeave={leave} onPointerDown={press}>
        <planeGeometry args={[WIDTH, WIDTH * (PANEL_HEIGHT / PANEL_WIDTH)]} />
        <meshBasicMaterial map={texture} transparent depthTest={false} depthWrite={false} toneMapped={false} fog={false} />
      </mesh>
      <mesh ref={dotRef} renderOrder={9501} visible={false} raycast={() => null}>
        <circleGeometry args={[0.022, 20]} />
        <meshBasicMaterial color="#ffe45c" transparent depthTest={false} depthWrite={false} toneMapped={false} fog={false} />
      </mesh>
    </group>
  )
}
