import { useFrame } from '@react-three/fiber'
import { useXR } from '@react-three/xr'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { drawStar } from '../menu/drawPanel'
import type { Quests } from '../quests/quests'
import { STARS } from '../quests/stars'
import { POWERS, type Power } from '../powers/powers'

interface XRStatusPanelProps {
  readonly power: Power
  readonly learned: readonly boolean[]
  readonly quests: Quests
  readonly following: number
  readonly hidden: boolean
  readonly speed: number
  readonly isCasting: boolean
  readonly riderPositionRef: React.RefObject<THREE.Vector3>
}

function drawStatusPanel(
  canvas: HTMLCanvasElement,
  power: Power,
  speed: number,
  isCasting: boolean,
  learned: readonly boolean[],
  earned: string,
  words: readonly string[],
) {
  const context = canvas.getContext('2d')
  if (context === null) return

  context.clearRect(0, 0, canvas.width, canvas.height)
  context.fillStyle = 'rgba(7, 20, 36, 0.9)'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.strokeStyle = power.color
  context.lineWidth = 10
  context.strokeRect(5, 5, canvas.width - 10, canvas.height - 10)

  context.fillStyle = '#8bdcff'
  context.font = '600 28px system-ui, sans-serif'
  context.fillText('POWER', 34, 50)
  context.fillStyle = '#ffffff'
  context.font = '700 50px system-ui, sans-serif'
  context.fillText(power.name.toUpperCase(), 34, 108)

  context.fillStyle = '#a9c5d8'
  context.font = '600 27px system-ui, sans-serif'
  context.fillText(`SPEED  ${speed.toFixed(1)} m/s`, 34, 158)

  // Laid out like the right stick that picks them: up, right, down, left.
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.font = '800 28px system-ui, sans-serif'
  const places = [[585, 40], [675, 96], [585, 152], [495, 96]] as const
  POWERS.forEach((option, i) => {
    const [x, y] = places[i]
    const chosen = option.id === power.id
    context.fillStyle = chosen ? option.color : 'rgba(100, 116, 139, 0.4)'
    context.fillRect(x - 64, y - 24, 128, 48)
    context.fillStyle = chosen ? '#071424' : '#d7e4ec'
    context.fillText(learned[i] ? option.name : '?', x, y)
  })
  if (isCasting) {
    context.fillStyle = power.color
    context.fillRect(577, 88, 16, 16)
  }
  STARS.forEach((star, i) => {
    const x = 34 + [0, 215, 520][i]
    drawStar(context, x + 14, 226, 15, earned.includes(star))
    context.textAlign = 'left'
    context.font = '600 25px system-ui, sans-serif'
    context.fillStyle = '#ffffff'
    context.fillText(words[i], x + 38, 228)
  })
  context.textAlign = 'start'
  context.textBaseline = 'alphabetic'
}

export function XRStatusPanel({
  power,
  learned,
  quests,
  following,
  hidden,
  speed,
  isCasting,
  riderPositionRef,
}: XRStatusPanelProps) {
  const earned = [...quests.earned].join()
  const session = useXR((state) => state.session)
  const spriteRef = useRef<THREE.Sprite>(null)
  const canvas = useMemo(() => {
    const element = document.createElement('canvas')
    element.width = 768
    element.height = 256
    return element
  }, [])
  const texture = useMemo(() => {
    const result = new THREE.CanvasTexture(canvas)
    result.colorSpace = THREE.SRGBColorSpace
    result.generateMipmaps = false
    result.minFilter = THREE.LinearFilter
    return result
  }, [canvas])

  useEffect(() => {
    drawStatusPanel(canvas, power, speed, isCasting, learned, earned, [`Penguins ${following}`, quests.trick.words, 'Mixtape'])
    texture.needsUpdate = true
  }, [power, canvas, earned, following, isCasting, learned, quests, speed, texture])

  useEffect(() => () => texture.dispose(), [texture])

  useFrame(() => {
    if (spriteRef.current === null || riderPositionRef.current === null) return
    // Kept low and well off to the side. At +2.5 up and +1.45 across this
    // billboard sat directly in the forward sightline, and depthTest is off so
    // it drew over the snowfield rather than being occluded by it.
    spriteRef.current.position.copy(riderPositionRef.current)
    spriteRef.current.position.x += 3
    spriteRef.current.position.y += 0.9
  })

  if (session === undefined || hidden) return null

  return (
    <sprite ref={spriteRef} scale={[2.8, 0.933, 1]} renderOrder={9000}>
      <spriteMaterial
        map={texture}
        transparent
        depthTest={false}
        depthWrite={false}
        toneMapped={false}
      />
    </sprite>
  )
}
