import { useFrame } from '@react-three/fiber'
import { useXR } from '@react-three/xr'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import type { SignatureId } from '../character/characters'
import type { GameWorld } from '../game/gameWorld'
import { installTestHook } from '../ui/testHook'
import { CALLOUTS, SHOW_SECONDS, stepCallouts } from './callouts'
import { CALLOUT_FONT, CELL_HEIGHT, CELL_WIDTH, drawCalloutSheet, SHEET_COLUMNS, SHEET_ROWS } from './calloutSheet'

const WIDTH = 6.6
/** Metres above the rider and further down the hill: over the way ahead, never across it. */
const ABOVE = 4.7
/** A player in a headset looks from their own height above the chase view. */
const ABOVE_IN_VR = 6.8
const AHEAD = 3
/** How quickly it keeps up with the rider. */
const FOLLOW = 7

/** Pops up in the world, not on the glasses, so it is easy on the eyes in a headset. */
export function CalloutSign({ world, signature }: { readonly world: GameWorld; readonly signature: SignatureId }) {
  const { callouts, rider, flock, tricks, quests } = world
  const above = useXR((state) => state.session) === undefined ? ABOVE : ABOVE_IN_VR
  const { sprite, texture, canvas } = useMemo(() => {
    const canvas = document.createElement('canvas')
    drawCalloutSheet(canvas)
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.repeat.set(1 / SHEET_COLUMNS, 1 / SHEET_ROWS)
    const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false, fog: false })
    const sprite = new THREE.Sprite(material)
    sprite.renderOrder = 8000
    return { sprite, texture, canvas }
  }, [])
  const target = useMemo(() => new THREE.Vector3(), [])

  useEffect(() => {
    let gone = false
    // Drawn again once the lettering has arrived.
    document.fonts?.load(`100px ${CALLOUT_FONT}`).then((faces) => {
      if (gone || faces.length === 0) return
      drawCalloutSheet(canvas)
      texture.needsUpdate = true
    }).catch(() => {})
    return () => {
      gone = true
      texture.dispose()
      sprite.material.dispose()
    }
  }, [canvas, sprite, texture])

  useEffect(() => installTestHook({ callout: () => callouts.showing }), [callouts])

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05)
    stepCallouts(callouts, rider, flock, tricks, dt, quests.fresh, world.rollers.smashed + world.chase.hits, signature)
    const { showing, age } = callouts
    // Kept in the scene at no size from the start, so its first showing does not stutter.
    if (showing === null) {
      sprite.scale.setScalar(1e-4)
      sprite.material.opacity = 0
      sprite.position.copy(rider.position)
      return
    }
    const index = CALLOUTS.indexOf(showing)
    texture.offset.set(
      (index % SHEET_COLUMNS) / SHEET_COLUMNS,
      1 - (Math.floor(index / SHEET_COLUMNS) + 1) / SHEET_ROWS,
    )
    target.copy(rider.position)
    target.x += Math.sin(rider.heading) * AHEAD
    target.y += above + age * 0.35
    target.z += Math.cos(rider.heading) * AHEAD
    if (age < dt * 1.5) sprite.position.copy(target)
    else sprite.position.lerp(target, 1 - Math.exp(-FOLLOW * dt))
    // Springs in past full size, then settles.
    const pop = 1 - Math.exp(-9 * age) * Math.cos(13 * age)
    sprite.scale.set(WIDTH * pop, (WIDTH * pop * CELL_HEIGHT) / CELL_WIDTH, 1)
    sprite.material.rotation = Math.sin(age * 9) * 0.05 * Math.exp(-2 * age)
    sprite.material.opacity = Math.min(1, (SHOW_SECONDS - age) / 0.3)
  })

  return <primitive object={sprite} />
}
