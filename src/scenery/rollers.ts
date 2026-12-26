import * as THREE from 'three'
import { canyonAt, canyonHalfWidth, COURSE, courseHeight, gullyCentre } from '../course/courseProfile'
import type { GameWorld } from '../game/gameWorld'
import { growth, type SnowShape } from '../snow/snowShape'
import { TERRAIN_GRAVITY } from '../xr/surfacePhysics'
import { createRandom } from './lowPoly'

/** A great boulder that drops off the rim ahead of the rider and rolls on down the run. */
export interface Roller {
  readonly position: THREE.Vector3
  readonly velocity: THREE.Vector3
  /** Turned about its heading first, so it rolls the way it goes. */
  readonly rotation: THREE.Euler
  readonly size: number
  /** z at which it comes down, and where beside the riding line it then rolls. */
  readonly dropZ: number
  readonly lane: number
  /** Which rim it waits on: -1 or 1. */
  readonly side: number
  /** z at which it comes to rest. */
  readonly endZ: number
  stage: 'waiting' | 'falling' | 'rolling' | 'flying' | 'resting'
  /** Seconds since it left the rim. */
  age: number
  across: number
  speed: number
}

export interface Rollers {
  list: Roller[]
  /** Counted since the run began: riders hit, boulders blasted away, and landings. */
  bumps: number
  smashed: number
  thuds: number
  /** Seconds before the rider can be bumped again. */
  mercy: number
}

/** Slow enough to be caught by anyone riding forward. */
const ROLL_SPEED = 5
const FALL_SECONDS = 1.3
/** It comes down this far ahead of the rider, and further for each m/s they ride. */
const WARNING = 16
const WARNING_PACE = 0.9
/** Where it ends up, from the riding line, and over how many metres it slows and gives way. */
const ASIDE = 6
const GIVE_WAY = 14
/** Speed kept by a rider who runs into one, and seconds before the next can count. */
const BUMP_KEEPS = 0.5
const MERCY = 1
const RIDER_REACH = 0.4
/** A Push catches boulders behind its near end too, and more to the side as it goes. */
const PUSH_BEHIND = 9
const PUSH_SPREAD = 0.12

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value))
}

function place(roller: Roller): void {
  const x = gullyCentre(roller.dropZ) + roller.side * (canyonHalfWidth(roller.dropZ) + 8)
  roller.position.set(x, courseHeight(x, roller.dropZ) + roller.size, roller.dropZ)
  roller.velocity.set(0, 0, 0)
  roller.stage = 'waiting'
  roller.age = 0
  roller.across = x - gullyCentre(roller.dropZ)
  roller.speed = ROLL_SPEED
}

/** The rolling boulders of the course being ridden, up on their rims. */
export function createRollers(): Rollers {
  const random = createRandom(COURSE.scenery.seed + 1)
  const list = (COURSE.rollers ?? []).map(({ z, x }, i) => {
    const roller: Roller = {
      position: new THREE.Vector3(),
      velocity: new THREE.Vector3(),
      rotation: new THREE.Euler(random() * 6, 0, 0, 'YXZ'),
      size: 1.25 + random() * 0.25,
      dropZ: z,
      lane: x,
      side: i % 2 === 0 ? -1 : 1,
      endZ: (canyonAt(z)?.[1] ?? z + 40) - 2 - (i % 3) * 5,
      stage: 'waiting',
      age: 0,
      across: 0,
      speed: 0,
    }
    place(roller)
    return roller
  })
  return { list, bumps: 0, smashed: 0, thuds: 0, mercy: 0 }
}

export function resetRollers(rollers: Rollers): void {
  Object.assign(rollers, createRollers())
}

function isPushed({ position, size }: Roller, shape: SnowShape): boolean {
  if (shape.kind !== 'push') return false
  const sin = Math.sin(shape.heading)
  const cos = Math.cos(shape.heading)
  const dx = position.x - shape.x
  const dz = position.z - shape.z
  const along = dx * sin + dz * cos
  if (along < -PUSH_BEHIND || along > shape.length * growth(shape.age) + size) return false
  return Math.abs(dx * cos - dz * sin) < shape.width / 2 + size + Math.max(0, along) * PUSH_SPREAD
}

function throwAway(roller: Roller, shape: SnowShape): void {
  const { position, velocity } = roller
  const side = position.x < gullyCentre(position.z) ? -1 : 1
  // Up, onward and out to the rocks: never back at the rider.
  velocity.set(Math.sin(shape.heading) * 12 + side * 9, 13, Math.cos(shape.heading) * 15)
  roller.stage = 'flying'
}

/** Moves one boulder along. True if it hit the floor of the canyon just now. */
function move(roller: Roller, heightAt: (x: number, z: number) => number, dt: number): boolean {
  const { position, velocity, rotation, size } = roller
  if (roller.stage === 'flying') {
    velocity.y -= TERRAIN_GRAVITY * dt
    position.addScaledVector(velocity, dt)
    rotation.x += 9 * dt
    rotation.z += 5 * dt
    const rest = heightAt(position.x, position.z) + size * 0.5
    if (velocity.y < 0 && position.y <= rest) {
      position.y = rest
      roller.stage = 'resting'
    }
    return false
  }

  roller.age += dt
  const { x, z } = position
  const left = roller.endZ - z
  const giving = 1 - clamp01(left / GIVE_WAY)
  // Whatever knocked it on wears off.
  roller.speed += (ROLL_SPEED * (1 - giving * 0.8) - roller.speed) * (1 - Math.exp(-1.5 * dt))
  const bend = (gullyCentre(z + 0.5) - gullyCentre(z - 0.5))
  position.z += (roller.speed / Math.hypot(1, bend)) * dt
  const fallen = clamp01(roller.age / FALL_SECONDS)
  const lane = roller.lane + (Math.sign(roller.lane) * ASIDE - roller.lane) * giving
  if (roller.stage === 'falling') {
    const rim = roller.side * (canyonHalfWidth(roller.dropZ) + 8)
    roller.across = rim + (lane - rim) * fallen
  } else {
    roller.across += (lane - roller.across) * (1 - Math.exp(-2 * dt))
  }
  position.x = gullyCentre(position.z) + roller.across

  const floor = heightAt(position.x, position.z) + size * 0.85
  velocity.y -= TERRAIN_GRAVITY * dt
  position.y += velocity.y * dt
  if (position.y <= floor || (roller.stage === 'rolling' && position.y < floor + 0.4)) {
    position.y = floor
    velocity.y = 0
  }
  const dx = position.x - x
  const dz = position.z - z
  rotation.y = Math.atan2(dx, dz)
  rotation.x += Math.hypot(dx, dz) / size
  if (roller.stage === 'falling' && fallen === 1) {
    roller.stage = 'rolling'
    return true
  }
  if (position.z >= roller.endZ) roller.stage = 'resting'
  return false
}

/** Call once per frame, after the rider has moved and while casts are still growing. */
export function stepRollers({ rollers, rider, shapes, surface }: GameWorld, dt: number): void {
  if (rollers.list.length === 0) return
  rollers.mercy = Math.max(0, rollers.mercy - dt)
  const { position, velocity } = rider
  const pace = Math.hypot(velocity.x, velocity.z)
  const heightAt = (x: number, z: number) => surface.getSnowHeight(x, z)
  for (const roller of rollers.list) {
    if (roller.stage === 'waiting') {
      const away = roller.dropZ - position.z
      if (away < 0 || away > WARNING + pace * WARNING_PACE) continue
      roller.stage = 'falling'
      roller.velocity.y = 3
    }
    if (roller.stage === 'resting') continue
    if (move(roller, heightAt, dt)) rollers.thuds += 1
    if (roller.stage === 'flying') continue

    const push = shapes.active.find((shape) => isPushed(roller, shape))
    if (push) {
      throwAway(roller, push)
      rollers.smashed += 1
      continue
    }
    const dx = roller.position.x - position.x
    const dz = roller.position.z - position.z
    const touching = Math.hypot(dx, dz) < roller.size + RIDER_REACH
      && Math.abs(position.y - roller.position.y) < roller.size
    if (!touching || rollers.mercy > 0 || rider.fallen > 0) continue
    rollers.bumps += 1
    rollers.mercy = MERCY
    // The boulder is knocked on ahead, and the rider is slowed but keeps their feet.
    roller.speed = Math.max(roller.speed, pace * 0.9)
    velocity.x *= BUMP_KEEPS
    velocity.z *= BUMP_KEEPS
  }
}
