import * as THREE from 'three'
import { COURSE, courseHeight, gullyCentre } from '../course/courseProfile'
import type { GameWorld } from '../game/gameWorld'

/** A living avalanche: grumpy, enormous, and only after somebody to play with. */
export interface Chase {
  /** `ahead` is looming over a wall further down; `dizzy` is what a Push does to it there. */
  stage: 'none' | 'asleep' | 'waking' | 'chasing' | 'ahead' | 'dizzy' | 'friend'
  /** Seconds in this stage. */
  age: number
  /** z its snow has reached, and metres from there to the rider. */
  front: number
  gap: number
  /** How close it feels, 0 to 1. Changes smoothly, for everything seen, heard and felt. */
  danger: number
  /** It lets the rider get going before it follows. */
  waiting: boolean
  /** Seconds left of stumbling, and z of whatever it will trip over next. */
  stumbling: number
  traps: number[]
  /** Seconds left of being wrapped in snow, after being caught. */
  snowball: number
  /** Where its face is, unless it is chasing, and which of the course's walls it stands behind next. */
  readonly face: THREE.Vector3
  next: number
  /** Seconds into its rhythm of lunging and tiring. */
  beat: number
  /** Counted since the run began. */
  catches: number
  stumbles: number
  hits: number
  roars: number
  lastCasts: number
  lastZ: number
}

/** It wakes when a rider is this near, and gives chase once they are past. */
const WAKES = 32
const PAST = 8
const YAWN = 0.7
/** Metres of start it gives: at first, after a wall or a fall, and after being hit. */
const START = 38
const AGAIN = 33
const AFTER_HIT = 45
/** Never further behind than this, or it would be forgotten. */
const LONGEST = 48
/** Its speed grows with the distance, so it is always near and rarely arrives. */
const CRAWL = 3
const KEENNESS = 0.3
/** Every few seconds it makes a lunge, but only from a distance. */
const BEAT = 8
const LUNGE = 2.4
const LUNGE_SPEED = 1.5
const LUNGE_FROM = 17
const CAUGHT = 1.5
/** Each catch leaves it this much lazier. */
const LAZIER = 0.82
const LAZIEST = 0.45
const MOVING = 4
/** What it does over snow a power has shaped. */
const TRIP_SECONDS = 1.6
const TRIP_SPEED = 0.2
const TRAP_AHEAD = 7
const TRAP_SPACING = 14
/** It dives under the snow this far before a wall, and rises behind it. */
const BURST_FROM = 30
const BEHIND_WALL = 12
const GROWL = 5
const DIZZY = 1.1
/** Out of breath here, just before the village. */
const FRIENDLY = 406
const FALL_SECONDS = 0.9
const SNOWBALL = 2.6

export function createChase(): Chase {
  const { monster } = COURSE
  const chase: Chase = {
    stage: monster ? 'asleep' : 'none', age: 0, front: -Infinity, gap: LONGEST, danger: 0, waiting: false,
    stumbling: 0, traps: [], snowball: 0, face: new THREE.Vector3(), next: 0, beat: 0,
    catches: 0, stumbles: 0, hits: 0, roars: 0, lastCasts: 0, lastZ: 0,
  }
  if (monster) put(chase, monster.sleeps.x, monster.sleeps.z)
  return chase
}

export function resetChase(chase: Chase): void {
  const { lastCasts } = chase
  Object.assign(chase, createChase(), { lastCasts })
}

function put({ face }: Chase, x: number, z: number): void {
  face.set(x, courseHeight(x, z), z)
}

function enter(chase: Chase, stage: Chase['stage']): void {
  chase.stage = stage
  chase.age = 0
}

function follow(chase: Chase, z: number, start: number): void {
  enter(chase, 'chasing')
  chase.front = z - start
  chase.stumbling = 0
  chase.traps.length = 0
  chase.beat = 0
}

/** Whether a Push reaches the wall it stands behind. */
function isBlasted({ shapes }: GameWorld, wall: number): boolean {
  return shapes.active.some(({ kind, z, heading, length }) =>
    kind === 'push' && z < wall + 8 && z + Math.cos(heading) * length > wall)
}

function chaseOn(chase: Chase, world: GameWorld, dt: number): void {
  const { rider } = world
  const { z } = rider.position
  if (chase.waiting) {
    chase.front = Math.min(chase.front, z - AGAIN)
    if (rider.fallen > 0 || Math.hypot(rider.velocity.x, rider.velocity.z) < MOVING) return
    chase.waiting = false
    chase.beat = 0
  }
  if (rider.fallen > 0) return

  chase.gap = z - chase.front
  const beat = chase.beat
  chase.beat = (beat + dt) % BEAT
  const lunging = chase.beat > BEAT - LUNGE && chase.gap > LUNGE_FROM
  if (lunging && beat <= BEAT - LUNGE) chase.roars += 1
  chase.stumbling = Math.max(0, chase.stumbling - dt)
  if (chase.traps.length > 0 && chase.front >= chase.traps[0]) {
    chase.traps.shift()
    chase.stumbles += 1
    chase.stumbling = TRIP_SECONDS
  }
  const lazy = Math.max(LAZIEST, LAZIER ** chase.catches)
  const speed = (CRAWL + KEENNESS * Math.max(0, chase.gap)) * lazy
    * (chase.stumbling > 0 ? TRIP_SPEED : lunging ? LUNGE_SPEED : 1)
  chase.front = Math.max(chase.front + speed * dt, z - LONGEST)
  chase.gap = z - chase.front
  if (chase.gap > CAUGHT) return

  // Swallowed, whirled round, and set down again where they were, wearing a good deal of snow.
  chase.catches += 1
  chase.snowball = FALL_SECONDS + SNOWBALL
  chase.waiting = true
  chase.front = z - AGAIN
  chase.traps.length = 0
  rider.velocity.set(0, 0, 0)
  rider.fallen = FALL_SECONDS
  rider.event = 'fall'
}

/** Call once per frame after the rider has moved, and not while a menu is open. */
export function stepChase(world: GameWorld, dt: number): void {
  const { chase, rider, caster } = world
  const { monster } = COURSE
  if (!monster || chase.stage === 'none') return
  const { z } = rider.position
  chase.age += dt
  chase.snowball = Math.max(0, chase.snowball - dt)

  // A rider who fell, or was moved, begins with a fair start.
  if (rider.event === 'fall' || rider.event === 'respawn' || Math.abs(z - chase.lastZ) > 5) chase.waiting = true
  chase.lastZ = z

  const chasing = chase.stage === 'chasing'
  if (caster.casts !== chase.lastCasts) {
    chase.lastCasts = caster.casts
    const trap = z + TRAP_AHEAD
    if (chasing && trap - (chase.traps[chase.traps.length - 1] ?? -Infinity) > TRAP_SPACING) chase.traps.push(trap)
  }

  while (monster.bursts[chase.next] !== undefined && z > monster.bursts[chase.next] + 4) {
    if (chase.stage === 'ahead') follow(chase, z, AGAIN)
    chase.next += 1
  }
  const wall = monster.bursts[chase.next] ?? Infinity

  if (z > FRIENDLY && chase.stage !== 'friend') {
    enter(chase, 'friend')
    put(chase, monster.friend.x, monster.friend.z)
  } else if (chase.stage === 'asleep' && z > monster.sleeps.z - WAKES) {
    enter(chase, 'waking')
  } else if (chase.stage === 'waking') {
    if (chase.age >= YAWN && chase.age - dt < YAWN) chase.roars += 1
    if (z > monster.sleeps.z + PAST) follow(chase, z, START)
  } else if (chasing && z > wall - BURST_FROM && !chase.waiting) {
    enter(chase, 'ahead')
    put(chase, gullyCentre(wall + BEHIND_WALL), wall + BEHIND_WALL)
    chase.next = monster.bursts.indexOf(wall)
  } else if (chase.stage === 'ahead') {
    // Up it comes, and then it grumbles now and again.
    if (Math.floor((chase.age + GROWL - YAWN) / GROWL) > Math.floor((chase.age - dt + GROWL - YAWN) / GROWL)) chase.roars += 1
    if (isBlasted(world, wall)) {
      chase.hits += 1
      chase.next += 1
      enter(chase, 'dizzy')
    }
  } else if (chase.stage === 'dizzy' && chase.age > DIZZY) {
    follow(chase, z, AFTER_HIT)
  }

  if (chase.stage === 'chasing') chaseOn(chase, world, dt)
  else chase.gap = LONGEST
  const near = chase.stage === 'chasing' && rider.fallen === 0 && !chase.waiting
    ? 1 - THREE.MathUtils.clamp((chase.gap - 3) / 45, 0, 1)
    : 0
  chase.danger += (near - chase.danger) * (1 - Math.exp(-(near > chase.danger ? 3 : 1.8) * dt))
}
