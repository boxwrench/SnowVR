import * as THREE from 'three'
import { chasmDepth, COURSE, gullyCentre } from '../course/courseProfile'
import type { RiderState } from '../ride/riderMotion'
import { createTrailPoint, type FollowTrail, type TrailPoint } from './followTrail'

export type Mood = 'waiting' | 'joining' | 'sliding' | 'cheering'

export interface Bird {
  readonly position: THREE.Vector3
  heading: number
  mood: Mood
  /** z past which this one joins even if the rider never came near; Infinity for villagers. */
  readonly joinsAt: number
  readonly homeX: number
  readonly homeZ: number
  readonly homeHeading: number
  /** Metres sunk into the snow while waiting. */
  readonly stuck: number
  /** Place in the line, or -1. */
  slot: number
  /** 0 in the narrow line behind the rider, 1 fanned out alongside. */
  spread: number
  /** 0 to 1 through the hop into line. */
  joined: number
  readonly from: THREE.Vector3
  /** Seconds of cheering left. */
  cheer: number
  /** 0 standing, 1 flat on its belly. */
  lie: number
  pitch: number
  /** Height of its own little hops. */
  hop: number
  clock: number
}

export interface Flock {
  readonly birds: Bird[]
  /** How many have been rescued this run. */
  following: number
  /** Landings applauded so far. */
  cheers: number
}

type HeightAt = (x: number, z: number) => number

const FIRST_ROW = 2.3
const ROW_GAP = 1.7
/** Where there is no room they slide two abreast, right behind the rider. */
const HALF_WIDTH = 0.9
/**
 * On open snow they fan out to both sides, where a player in a headset sees
 * them all. Metres to the side and behind, for each pair in turn.
 */
const FAN: readonly (readonly [number, number])[] = [
  [1.8, 0.5], [3.2, 0.5], [1.8, 2.1], [3.2, 2.1], [4.6, 0.5], [4.6, 2.1],
]
/** Snow this much higher or lower than the rider's own track is not room to ride. */
const LEVEL = 1.2
/** A stranded penguin this close to the rider comes along. */
const COME_ALONG = 10
const JOIN_SECONDS = 1.1
/** Beyond this a rescued bird starts from the end of the line, out of sight. */
const NEARBY = 24
const CHEER_SECONDS = 1.8
const VILLAGE = 405
/** Metres below the edge at which a rider over the chasm is clearly falling. */
const LOST = 0.8
const NOTICE = 45

const [, POWDER_END] = COURSE.powder
const [, WALL_END] = COURSE.wall
const [, GULLY_END] = COURSE.gully
const [CHASM_EDGE, CHASM_END] = COURSE.chasm

/** x (from the riding line), z, heading, metres stuck, and where the rescue happens. */
const STRANDED: readonly (readonly [number, number, number, number, number])[] = [
  [3.6, 92, 2.6, 0.42, POWDER_END], [-4.2, 104, 2.9, 0.12, POWDER_END], [4.6, 113, 0.3, 0.12, POWDER_END],
  [-5, 144.5, 0.1, 0, WALL_END], [-6.8, 143.4, 0.3, 0, WALL_END], [5.6, 144, -0.2, 0, WALL_END],
  [-5.4, 184, 0.4, 0, GULLY_END], [5, 236, -0.4, 0, GULLY_END], [-5, 281, 0.5, 0, GULLY_END],
  [-4.6, CHASM_EDGE - 3, 0, 0, CHASM_END], [-6, CHASM_EDGE - 3.6, 0.2, 0, CHASM_END], [5, CHASM_EDGE - 3, -0.1, 0, CHASM_END],
]

function createBird(x: number, z: number, heading: number, stuck: number, joinsAt: number, i: number): Bird {
  return {
    position: new THREE.Vector3(),
    heading,
    mood: 'waiting',
    joinsAt,
    homeX: x,
    homeZ: z,
    homeHeading: heading,
    stuck,
    slot: -1,
    spread: 1,
    joined: 0,
    from: new THREE.Vector3(),
    cheer: 0,
    lie: 0,
    pitch: 0,
    hop: 0,
    clock: i * 1.37,
  }
}

export function createFlock(heightAt: HeightAt): Flock {
  const birds = STRANDED.map(([x, z, heading, stuck, joinsAt], i) =>
    createBird(gullyCentre(z) + x, z, heading, stuck, joinsAt, i))
  // Villagers line both sides of the last stretch.
  for (let i = 0; i < 20; i += 1) {
    const side = i % 2 === 0 ? -1 : 1
    const row = Math.floor(i / 2)
    birds.push(createBird(side * (8 + (row % 3) * 0.9), 422 + row * 4.3, -side * 1.6, 0, Infinity, i + 12))
  }
  const flock = { birds, following: 0, cheers: 0 }
  resetFlock(flock, heightAt)
  return flock
}

export function resetFlock(flock: Flock, heightAt: HeightAt): void {
  flock.following = 0
  flock.birds.forEach((bird, i) => {
    bird.position.set(bird.homeX, heightAt(bird.homeX, bird.homeZ) - bird.stuck, bird.homeZ)
    bird.heading = bird.homeHeading
    bird.mood = 'waiting'
    bird.slot = -1
    bird.spread = 1
    bird.joined = 0
    bird.cheer = 0
    bird.lie = 0
    bird.pitch = 0
    bird.hop = 0
    bird.clock = i * 1.37
  })
}

/** Over the chasm and dropping, or already lying at the bottom. */
function isFalling({ position, checkpoint, grounded, fallen }: RiderState): boolean {
  return fallen > 0 || (!grounded
    && position.y < checkpoint.y - LOST
    && chasmDepth(position.x, position.z) > 0)
}

/** Extends the trail behind the rider, or draws it back to the edge when they fall. */
export function recordTrail(trail: FollowTrail, rider: RiderState): void {
  if (isFalling(rider)) trail.rewindTo(rider.checkpoint)
  else trail.record(rider)
}

const point: TrailPoint = createTrailPoint()
const target = new THREE.Vector3()

function turnToward(bird: Bird, heading: number, amount: number): void {
  const difference = Math.atan2(Math.sin(heading - bird.heading), Math.cos(heading - bird.heading))
  bird.heading += difference * amount
}

function wait(bird: Bird, rider: RiderState, dt: number, heightAt: HeightAt): void {
  const dx = rider.position.x - bird.position.x
  const dz = rider.position.z - bird.position.z
  const near = Math.hypot(dx, dz) < NOTICE
  if (bird.joinsAt === Infinity) bird.mood = rider.position.z > VILLAGE ? 'cheering' : 'waiting'
  // Stare at what blocks the way, glancing round when help arrives.
  const looking = near && (bird.mood === 'cheering' || Math.sin(bird.clock * 0.9) > -0.2)
  turnToward(bird, looking ? Math.atan2(dx, dz) : bird.homeHeading, 1 - Math.exp(-4 * dt))
  const excited = bird.mood === 'cheering' || bird.cheer > 0
  const pace = excited ? 7 : 4.2
  const height = excited ? 0.42 : near && bird.stuck < 0.3 ? 0.1 : 0
  bird.hop = Math.abs(Math.sin(bird.clock * pace)) * height
  bird.position.y = heightAt(bird.homeX, bird.homeZ) - bird.stuck
}

function follow(bird: Bird, trail: FollowTrail, scrambling: boolean, dt: number, heightAt: HeightAt): void {
  const row = Math.floor(bird.slot / 2)
  const side = bird.slot % 2 === 0 ? -1 : 1
  const [fanSide, fanBack] = FAN[row]
  trail.sample(fanBack, point)
  if (point.grounded) {
    const beside = heightAt(
      point.x + Math.cos(point.heading) * side * fanSide,
      point.z - Math.sin(point.heading) * side * fanSide,
    )
    const room = Math.abs(beside - point.y) < LEVEL ? 1 : 0
    bird.spread += (room - bird.spread) * (1 - Math.exp(-8 * dt))
  }
  const across = side * THREE.MathUtils.lerp(HALF_WIDTH, fanSide, bird.spread)
  trail.sample(THREE.MathUtils.lerp(FIRST_ROW + row * ROW_GAP, fanBack, bird.spread), point)
  target.set(
    point.x + Math.cos(point.heading) * across,
    point.y,
    point.z - Math.sin(point.heading) * across,
  )
  // Beside the rider's own track the snow may lie a little higher or lower.
  if (point.grounded) {
    const ground = heightAt(target.x, target.z)
    if (Math.abs(ground - target.y) < LEVEL) target.y = ground
  }

  if (bird.mood === 'joining') {
    bird.joined = Math.min(1, bird.joined + dt / JOIN_SECONDS)
    const t = THREE.MathUtils.smoothstep(bird.joined, 0, 1)
    bird.position.lerpVectors(bird.from, target, t)
    bird.hop = Math.sin(t * Math.PI) * 1.4
    bird.lie = Math.max(0, t * 2 - 1)
    if (bird.joined === 1) bird.mood = 'sliding'
  } else {
    bird.position.lerp(target, 1 - Math.exp(-(scrambling ? 9 : 20) * dt))
    bird.hop = bird.cheer > 0 ? Math.abs(Math.sin(bird.clock * 8)) * 0.35 : 0
    bird.lie += (1 - bird.lie) * (1 - Math.exp(-6 * dt))
  }
  turnToward(bird, point.heading, 1 - Math.exp(-10 * dt))
  bird.pitch += (-Math.atan(point.slope) - bird.pitch) * (1 - Math.exp(-10 * dt))
}

/** Moves every penguin. Call after the rider has moved and the trail is recorded. */
export function stepFlock(
  flock: Flock,
  rider: RiderState,
  trail: FollowTrail,
  dt: number,
  heightAt: HeightAt,
): void {
  const applause = rider.event === 'land' && rider.airTime > 0.8 && rider.landingQuality > 0.8
  let applauded = false
  const scrambling = isFalling(rider)
  for (const bird of flock.birds) {
    bird.clock += dt
    bird.cheer = Math.max(0, bird.cheer - dt)
    if (applause && bird.position.distanceTo(rider.position) < NOTICE) {
      bird.cheer = CHEER_SECONDS
      applauded = true
    }

    const near = bird.joinsAt !== Infinity
      && Math.hypot(rider.position.x - bird.homeX, rider.position.z - bird.homeZ) < COME_ALONG
    if (bird.mood === 'waiting' && (near || rider.position.z > bird.joinsAt) && rider.fallen === 0) {
      bird.mood = 'joining'
      bird.slot = flock.following
      flock.following += 1
      bird.from.copy(bird.position)
      if (bird.position.distanceTo(rider.position) > NEARBY) {
        trail.sample(NEARBY, point)
        bird.from.set(point.x, point.y, point.z)
      }
    }
    if (bird.slot >= 0) follow(bird, trail, scrambling, dt, heightAt)
    else wait(bird, rider, dt, heightAt)
  }
  if (applauded) flock.cheers += 1
}
