import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { createSprayPoints } from '../environment/SnowSpray'
import { SprayPool } from '../environment/sprayPool'
import type { GameWorld } from '../game/gameWorld'
import { createPropMaterial } from '../scenery/propMaterial'
import { MONSTER_SHADOW } from '../snow/SnowMaterial'
import { installTestHook } from '../ui/testHook'
import { BROW, createBrow, createEye, createHead, createJaw, createTumble, EYES, JAW_HINGE } from './monsterGeometry'
import { placeTumble, type Tumble, TUMBLES } from './wave'

const TAU = Math.PI * 2
/** Seconds its mouth stays open. */
const ROAR = 1.25
/** How big it is while chasing, looming over a wall, and once it has calmed down. */
const SIZES = { chasing: 1.5, ahead: 1.25, asleep: 0.85, friend: 0.5 }
/** Lumps of the wave that turn into the snowball round a rider who was caught. */
const SNOWBALLS = 5

const smooth = (from: number, to: number, value: number) => THREE.MathUtils.smoothstep(value, from, to)

function createParts() {
  const material = createPropMaterial()
  const part = (geometry: THREE.BufferGeometry, count: number) => {
    const mesh = new THREE.InstancedMesh(geometry, material, count)
    mesh.frustumCulled = false
    mesh.visible = false
    return mesh
  }
  const parts = {
    head: part(createHead(), 1), jaw: part(createJaw(), 1), eyes: part(createEye(), 2), brows: part(createBrow(), 2),
    wave: part(createTumble(), TUMBLES + SNOWBALLS),
  }
  const pool = new SprayPool(300)
  const powder = createSprayPoints(pool, 3.2)
  const group = new THREE.Group()
  group.add(...Object.values(parts), powder.points)
  return { group, material, parts, pool, powder }
}

/** The living avalanche: a face with moods, the wave it rides, and the shadow it throws ahead. */
export function SnowMonster({ world }: { readonly world: GameWorld }) {
  const { chase, rider, surface } = world
  const { group, material, parts, pool, powder } = useMemo(createParts, [])
  const scratch = useMemo(() => ({
    object: new THREE.Object3D(), root: new THREE.Matrix4(), matrix: new THREE.Matrix4(),
    origin: new THREE.Vector3(), velocity: new THREE.Vector3(),
    tumble: { x: 0, z: 0, lift: 0, size: 0 } as Tumble,
  }), [])
  /** How it is shown just now. It never jumps from one place to another: it sinks, and rises again. */
  const show = useMemo(() => ({
    stage: 'none', at: new THREE.Vector3(), yaw: 0, up: 0, size: 1, awake: 0, joy: 0, wave: 0,
    roars: 0, roar: ROAR, clock: 0, owed: 0, burst: false, x: 0,
  }), [])

  useEffect(() => () => {
    for (const mesh of Object.values(parts)) {
      mesh.geometry.dispose()
      mesh.dispose()
    }
    material.dispose()
    powder.geometry.dispose()
    powder.material.dispose()
    MONSTER_SHADOW.value.w = 0
  }, [material, parts, powder])

  useEffect(() => installTestHook({
    chase: () => ({ stage: chase.stage, gap: chase.gap, danger: chase.danger, catches: chase.catches, hits: chase.hits }),
  }), [chase])

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05)
    const here = chase.stage !== 'none'
    group.visible = here
    MONSTER_SHADOW.value.w = here ? 0.95 * smooth(0.12, 0.4, chase.danger) : 0
    if (!here) {
      show.stage = 'none'
      return
    }
    const { object, root, matrix, origin, velocity, tumble } = scratch
    const { position } = rider
    show.clock += dt
    const { clock } = show
    const towards = (value: number, goal: number, rate: number) => value + (goal - value) * (1 - Math.exp(-rate * dt))

    // ─── WHERE IT IS ───
    const wanted = chase.stage === 'waking' ? 'asleep' : chase.stage === 'dizzy' ? 'ahead' : chase.stage
    if (show.stage === 'none' || (show.stage !== wanted && show.up < 0.04)) {
      show.up = show.stage === 'none' && wanted === 'asleep' ? 1 : 0
      show.stage = wanted
      show.burst = wanted === 'ahead' || wanted === 'friend'
      if (wanted === 'asleep') show.awake = 0
      if (wanted === 'asleep' || wanted === 'chasing') show.yaw = wanted === 'chasing' ? 0 : Math.PI * 0.86
    }
    const leaving = show.stage !== wanted || chase.stage === 'dizzy'
    show.up = towards(show.up, leaving ? 0 : 1, leaving ? (chase.stage === 'dizzy' ? 4.5 : 9) : 5.5)
    if (show.roars !== chase.roars) {
      if (chase.roars > show.roars) show.roar = 0
      show.roars = chase.roars
    }
    show.roar = Math.min(ROAR, show.roar + dt)
    const roaring = Math.sin(smooth(0, 1, show.roar / ROAR) * Math.PI)
    show.awake = towards(show.awake, chase.stage === 'asleep' ? 0 : 1, 4)
    show.joy = towards(show.joy, show.stage === 'friend' ? 1 : 0, 3)

    const size = SIZES[show.stage as keyof typeof SIZES] ?? 1
    let sway = Math.sin(clock * 1.7) * 0.05
    if (show.stage === 'chasing') {
      show.x = towards(show.x, position.x, 1.5)
      const z = position.z - Math.max(16, chase.gap) - 6
      show.at.set(show.x, surface.getSnowHeight(THREE.MathUtils.clamp(show.x, -50, 50), z) + 1.5 + Math.abs(Math.sin(clock * 3.1)) * 1.1, z)
      show.yaw = 0
      sway *= 2
    } else {
      show.at.copy(chase.face)
      if (show.stage === 'ahead') show.at.y += 5
      if (show.stage === 'friend') show.at.y += Math.abs(Math.sin(clock * 3.4)) * 0.8
      // Turns to look at the rider, without ever turning its back.
      const look = Math.atan2(position.x - chase.face.x, position.z - chase.face.z)
      if (show.awake > 0.3) show.yaw += Math.atan2(Math.sin(look - show.yaw), Math.cos(look - show.yaw)) * (1 - Math.exp(-4 * dt))
    }
    const dizzy = chase.stage === 'dizzy' ? 1 : 0
    const breath = 1 + Math.sin(clock * (1.4 + show.awake * 1.6)) * 0.02
    object.position.copy(show.at)
    object.position.y -= (1 - show.up) * 11 * size + (1 - show.awake) * 1.9
    object.rotation.set(-roaring * 0.16 + (1 - show.awake) * 0.18, show.yaw, sway + dizzy * Math.sin(clock * 14) * 0.18, 'YXZ')
    object.scale.set(size * (2 - breath), size * breath * (1 + roaring * 0.06), size)
    object.updateMatrix()
    root.copy(object.matrix)

    // ─── ITS FACE ───
    const visible = show.up > 0.03
    parts.head.visible = parts.jaw.visible = parts.eyes.visible = parts.brows.visible = visible
    const put = (mesh: THREE.InstancedMesh, i: number) => {
      object.updateMatrix()
      mesh.setMatrixAt(i, matrix.multiplyMatrices(root, object.matrix))
      mesh.instanceMatrix.needsUpdate = true
    }
    if (visible) {
      parts.head.setMatrixAt(0, root)
      parts.head.instanceMatrix.needsUpdate = true
      object.scale.setScalar(1)
      object.position.set(JAW_HINGE[0], JAW_HINGE[1], JAW_HINGE[2])
      object.rotation.set(0.06 + roaring * 0.62 + show.joy * 0.24 + dizzy * 0.4, 0, 0)
      put(parts.jaw, 0)
      const blink = Math.sin(clock * 0.9) > 0.985 ? 0.15 : 1
      for (const side of [-1, 1]) {
        const i = side < 0 ? 0 : 1
        const swirl = clock * 11 * side
        object.position.set(side * EYES.x + dizzy * Math.cos(swirl) * 0.3, EYES.y + dizzy * Math.sin(swirl) * 0.22, EYES.z)
        object.rotation.set(0, side * 0.2, side * (0.28 - show.joy * 0.28))
        const wide = Math.max(0.05, show.awake * blink * (1 + show.joy * 0.35 - roaring * 0.12))
        object.scale.set(1 - show.joy * 0.12, wide, 1)
        put(parts.eyes, i)
        // Down in the middle is cross; up in the middle is pleased.
        object.position.set(side * BROW.x, BROW.y - 0.12 - (1 - show.awake) * 0.55 + show.joy * 0.45 + dizzy * 0.5 + roaring * 0.12, BROW.z)
        object.rotation.set(0, side * 0.24, side * (0.42 * show.awake - show.joy * 0.68 - dizzy * 0.7))
        object.scale.set(side, 1, 1)
        // Mirrored parts would be drawn inside out, so this one is turned round instead.
        if (side < 0) {
          object.scale.setScalar(1)
          object.rotation.set(0, Math.PI - 0.24, 0.42 * show.awake - show.joy * 0.68 - dizzy * 0.7)
        }
        put(parts.brows, i)
      }
    }

    // ─── THE WAVE ───
    const riding = chase.stage === 'chasing'
    show.wave = towards(show.wave, riding ? 1 : 0, riding ? 2.5 : 1.6)
    parts.wave.visible = show.wave > 0.02 || chase.snowball > 0
    const ground = (x: number, z: number) => surface.getStandingHeight(THREE.MathUtils.clamp(x, -58, 58), z)
    show.owed += show.wave * (20 + chase.danger * 200) * dt
    if (parts.wave.visible) {
      for (let i = 0; i < TUMBLES; i += 1) {
        placeTumble(i, position, chase.gap, chase.danger, clock, tumble)
        object.position.set(tumble.x, ground(tumble.x, tumble.z) + tumble.lift - (1 - show.wave) * 4, tumble.z)
        object.rotation.set(clock * (3 + (i % 5)), i * 1.7, clock * (i % 3))
        object.scale.setScalar(Math.max(1e-4, tumble.size * show.wave))
        object.updateMatrix()
        parts.wave.setMatrixAt(i, object.matrix)
        if (show.owed >= 1 && i > TUMBLES * 0.35 && Math.random() < 0.12) {
          show.owed -= 1
          velocity.set(-Math.sign(tumble.x - position.x) * 2.5 + rider.velocity.x * 0.8, 3.5, rider.velocity.z * 0.95 + 3)
          pool.emit(2, origin.copy(object.position).setY(object.position.y + tumble.size * 1.3), velocity, 2.2)
        }
      }
      show.owed = Math.min(show.owed, 8)

      // Wrapped in snow, and shaking it off.
      const wrapped = rider.fallen > 0 ? 0 : smooth(0, 0.35, chase.snowball)
      for (let i = 0; i < SNOWBALLS; i += 1) {
        const angle = (i / SNOWBALLS) * TAU
        object.position.set(position.x + Math.cos(angle) * 0.42, position.y + 0.55 + (i % 2) * 0.35, position.z + Math.sin(angle) * 0.42)
        object.rotation.set(Math.sin(clock * 22) * 0.12 + i, i * 2, Math.cos(clock * 19) * 0.12)
        object.scale.setScalar(Math.max(1e-4, wrapped * 0.55))
        object.updateMatrix()
        parts.wave.setMatrixAt(TUMBLES + i, object.matrix)
      }
      if (wrapped > 0 && wrapped < 1) {
        velocity.set(0, 3, 0)
        pool.emit(5, origin.copy(position).setY(position.y + 0.9), velocity, 3)
      }
      parts.wave.instanceMatrix.needsUpdate = true
    }

    // ─── POWDER: bursting out, roaring, and being hit ───
    if (show.burst && show.up > 0.12 && show.up < 0.8) {
      origin.copy(show.at).setY(show.at.y + 1)
      velocity.set((Math.random() - 0.5) * 16, 11, (Math.random() - 0.5) * 9)
      pool.emit(9, origin, velocity, 4)
    } else if (show.up >= 0.8) show.burst = false
    if (dizzy) {
      velocity.set((Math.random() - 0.5) * 18, 8, (Math.random() - 0.5) * 12)
      pool.emit(8, origin.copy(show.at).setY(show.at.y + 5), velocity, 5)
    } else if (roaring > 0.4 && visible && !riding) {
      const reach = 5 * size
      origin.set(show.at.x + Math.sin(show.yaw) * reach, show.at.y + 2.6 * size, show.at.z + Math.cos(show.yaw) * reach)
      velocity.set(Math.sin(show.yaw) * 14, 1.5, Math.cos(show.yaw) * 14)
      pool.emit(3, origin, velocity, 2.4)
    }
    pool.step(dt, surface.getSnowHeight.bind(surface))
    powder.geometry.attributes.position.needsUpdate = true
    powder.geometry.attributes.aLife.needsUpdate = true

    // ─── ITS SHADOW, creeping past the rider ───
    MONSTER_SHADOW.value.set(
      show.stage === 'chasing' ? show.x : position.x,
      position.z - 3 + 25 * smooth(0.1, 0.9, chase.danger) + Math.sin(clock * 3.1) * 0.5,
      7,
      MONSTER_SHADOW.value.w,
    )
  })

  return <primitive object={group} />
}
