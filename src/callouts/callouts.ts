import { COURSE } from '../course/courseProfile'
import type { Flock } from '../penguins/flock'
import type { RiderState } from '../ride/riderMotion'
import type { Tricks } from '../tricks/tricks'

/** In the order they are drawn on the sheet. */
export const CALLOUTS = [
  'RADICAL!', 'GNARLY!', 'TUBULAR!', 'COWABUNGA!', 'BOOYAH!', 'WIPEOUT!', 'BFFs 4EVER!', 'AWESOME!',
  'BACKFLIP!', '360 SPIN!', 'DOUBLE TROUBLE!', 'STELLAR!',
] as const
export type Callout = typeof CALLOUTS[number]

export interface Callouts {
  showing: Callout | null
  /** Seconds since it appeared. */
  age: number
  /** How many have been shown. */
  count: number
  jumps: number
  tricks: number
  /** Whether the latest was earned by a trick. */
  forTrick: boolean
  following: number
  lastZ: number
}

export const SHOW_SECONDS = 1.5
const JUMPS: readonly Callout[] = ['RADICAL!', 'GNARLY!', 'TUBULAR!']
const BIG_AIR = 0.6
const CLEAN = 0.55
/** Rider's z, and what is called the first time they pass it on a run. */
const PLACES: readonly (readonly [number, Callout])[] = [
  [COURSE.wall[1] + 2, 'BOOYAH!'],
  [COURSE.chasm[1] + 3, 'COWABUNGA!'],
  [418, 'AWESOME!'],
]

export function createCallouts(): Callouts {
  return { showing: null, age: 0, count: 0, jumps: 0, tricks: 0, forTrick: false, following: 0, lastZ: 0 }
}

/** The trick's own name one time, plain praise the next. */
function praiseTrick(state: Callouts, { landedFlips, landedSpins }: Tricks): Callout | null {
  if (landedFlips + landedSpins === 0) return null
  if (landedFlips > 0 && landedSpins > 0) return 'STELLAR!'
  if (landedFlips + landedSpins > 1) return 'DOUBLE TROUBLE!'
  state.tricks += 1
  if (state.tricks % 2 === 1) return landedFlips > 0 ? 'BACKFLIP!' : '360 SPIN!'
  state.jumps += 1
  return JUMPS[state.jumps % JUMPS.length]
}

function choose(state: Callouts, rider: RiderState, flock: Flock): Callout | null {
  const { z } = rider.position
  const place = PLACES.find(([at]) => state.lastZ < at && z >= at)
  if (place) return place[1]
  if (rider.event === 'fall') return 'WIPEOUT!'
  if (rider.event === 'land' && rider.airTime > BIG_AIR && rider.landingQuality > CLEAN) {
    state.jumps += 1
    return JUMPS[state.jumps % JUMPS.length]
  }
  // Each group of three is one set of new friends.
  if (Math.ceil(flock.following / 3) > Math.ceil(state.following / 3)) return 'BFFs 4EVER!'
  return null
}

/** Call once per frame, after the rider, the tricks and the penguins have moved. */
export function stepCallouts(state: Callouts, rider: RiderState, flock: Flock, tricks: Tricks, dt: number): void {
  state.age += dt
  if (state.showing && state.age > SHOW_SECONDS) state.showing = null
  const trick = praiseTrick(state, tricks)
  const next = trick ?? choose(state, rider, flock)
  state.lastZ = rider.position.z
  state.following = flock.following
  // One at a time: a pile of words is just noise. A trick is always worth a word.
  if (next === null || (state.showing && trick === null)) return
  state.forTrick = trick !== null
  state.showing = next
  state.age = 0
  state.count += 1
}
