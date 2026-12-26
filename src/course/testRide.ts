import * as THREE from 'three'
import { createGameWorld, type GameWorld } from '../game/gameWorld'
import { placeRider, stepRider } from '../ride/riderMotion'
import type { PowerId } from '../snow/snowShape'
import { windowCentreFor } from '../snow/snowWindow'
import { stepRollers } from '../scenery/rollers'
import { stepChase } from '../monster/chase'
import { gullyCentre } from './courseProfile'

/** A player for the tests: holds forward, steers for a line, and casts where told. */
export const DT = 1 / 72
export const IDLE = {
  pos: new THREE.Vector3(999, 999, 1),
  depth: 0, berm: 0, ice: 0, wetness: 0, affectsRide: false, maxDepression: 1, maxBerm: 1,
}

interface Stroke {
  power: PowerId
  from: number
  to: number
}

interface Plan {
  from: number
  to: number
  x?: number
  speed?: number
  boost?: boolean
  seconds?: number
  /** How much the rescued penguins help, 0 to 1. */
  love?: number
  /** How well the character jumps; 1 is as usual. */
  spring?: number
  /** How fast the character is; 1 is as usual. */
  pace?: number
  /** How fast the character is on ice; 1 is as usual. */
  glide?: number
  /** Sized casts, made as the rider passes each z. */
  casts?: { at: number; power: PowerId }[]
  /** Jumps, made as the rider passes each z. */
  jumps?: number[]
  /** Held from the first z to the second. */
  paint?: Stroke | Stroke[]
}

interface Outcome {
  arrived: boolean
  seconds: number
  furthest: number
  falls: number
  exitSpeed: number
  /** Seconds off the ground. */
  airborne: number
}

/** A steady player: holds forward and steers for the middle of the run. */
export function ride(plan: Plan, world: GameWorld = createGameWorld()): Outcome {
  const { rider, surface, snow, shapes, ribbon, caster, aim } = world
  placeRider(rider, surface, plan.x ?? gullyCentre(plan.from), plan.from)
  rider.velocity.z = plan.speed ?? 0
  const casts = [...(plan.casts ?? [])]
  const jumps = [...(plan.jumps ?? [])]
  const strokes = [plan.paint ?? []].flat()
  const outcome: Outcome = { arrived: false, seconds: 0, furthest: plan.from, falls: 0, exitSpeed: 0, airborne: 0 }
  while (outcome.seconds < (plan.seconds ?? 20)) {
    outcome.seconds += DT
    const { position } = rider
    const ahead = 8 + rider.velocity.length() * 0.35
    const wanted = Math.atan2((plan.x ?? gullyCentre(position.z + ahead)) - position.x, ahead)
    const turn = THREE.MathUtils.clamp((wanted - rider.heading) * 3, -1, 1)
    // Points where they are going, as people do.
    aim.set(position.x + Math.sin(wanted) * 14, 0, position.z + Math.cos(wanted) * 14)
    if (casts.length > 0 && position.z >= casts[0].at) caster.fire(casts.shift()!.power, 1, rider, aim)
    const paint = strokes.find(({ from, to }) => position.z >= from && position.z < to)
    if (paint) caster.paint(paint.power, rider, aim)
    else caster.release()

    shapes.step(DT)
    snow.scrollTo(windowCentreFor(position.z, snow.centreZ))
    snow.update(DT, IDLE, 0.15, shapes.active)
    ribbon.step(DT)
    const jump = jumps.length > 0 && position.z >= jumps[0]
    if (jump) jumps.shift()
    stepRider(rider, { turn, forward: 1, boost: plan.boost ?? false, love: plan.love, spring: plan.spring, pace: plan.pace, glide: plan.glide, jump }, surface, DT)
    stepRollers(world, DT)
    const { catches } = world.chase
    stepChase(world, DT)
    const caught = world.chase.catches > catches
    if (!rider.grounded) outcome.airborne += DT
    if (rider.event === 'fall' && !caught) outcome.falls += 1
    outcome.furthest = Math.max(outcome.furthest, position.z)
    if (outcome.falls > 0) break
    if (position.z >= plan.to) {
      outcome.arrived = true
      break
    }
  }
  outcome.exitSpeed = Math.hypot(rider.velocity.x, rider.velocity.z)
  return outcome
}
