import type { SignatureId } from '../character/characters'
import { COURSE } from '../course/courseProfile'
import type { Flock } from '../penguins/flock'
import type { RiderState } from '../ride/riderMotion'
import type { StarId } from '../quests/stars'
import type { Tricks } from '../tricks/tricks'

/** In the order they are drawn on the sheet. */
export const CALLOUTS = [
  'RADICAL!', 'GNARLY!', 'TUBULAR!', 'COWABUNGA!', 'BOOYAH!', 'WIPEOUT!', 'BFFs 4EVER!', 'AWESOME!',
  'BACKFLIP!', '360 SPIN!', 'DOUBLE TROUBLE!', 'STELLAR!', 'MIXTAPE!', 'ALL STARS!',
  'BELLY SLIDE!', 'BATON TWIRL!', 'KICKFLIP!', 'AIR GUITAR!', 'HANDSTAND!', 'HELICOPTER!',
] as const
export type Callout = typeof CALLOUTS[number]

const SIGNATURE_NAMES: Record<SignatureId, Callout> = {
  belly: 'BELLY SLIDE!', twirl: 'BATON TWIRL!', kickflip: 'KICKFLIP!',
  guitar: 'AIR GUITAR!', handstand: 'HANDSTAND!', helicopter: 'HELICOPTER!',
}

export interface Callouts {
  showing: Callout | null
  /** Seconds since it appeared. */
  age: number
  /** How many have been shown. */
  count: number
  jumps: number
  tricks: number
  /** Tricks of two turns or more, which each rider does their own way. */
  bigTricks: number
  /** Whether the latest was earned by a trick. */
  forTrick: boolean
  following: number
  /** Rolling boulders blasted so far. */
  smashed: number
  lastZ: number
}

export const SHOW_SECONDS = 1.5
const JUMPS: readonly Callout[] = ['RADICAL!', 'GNARLY!', 'TUBULAR!']
const BIG_AIR = 0.6
const CLEAN = 0.55
const VILLAGE = 418
/** Further than anyone rides in one frame: they were set down there. */
const CARRIED = 6

/** What is called the first time a rider passes from one z to another on a run. */
function passing(from: number, to: number): Callout | null {
  if (to - from > CARRIED) return null
  const past = (at: number) => from < at && to >= at
  if (COURSE.walls.some(([, end]) => past(end + 2))) return 'BOOYAH!'
  if (COURSE.chasms.some(([, end]) => past(end + 3))) return 'COWABUNGA!'
  if (COURSE.monster && past(COURSE.monster.friend.z - 26)) return 'BFFs 4EVER!'
  return past(VILLAGE) ? 'AWESOME!' : null
}

export function createCallouts(): Callouts {
  return { showing: null, age: 0, count: 0, jumps: 0, tricks: 0, bigTricks: 0, forTrick: false, following: 0, smashed: 0, lastZ: 0 }
}

/** The trick's own name one time, plain praise the next. */
function praiseTrick(state: Callouts, { landedFlips, landedSpins }: Tricks, signature: SignatureId | null): Callout | null {
  if (landedFlips + landedSpins === 0) return null
  if (landedFlips + landedSpins > 1) {
    state.bigTricks += 1
    if (signature && state.bigTricks % 2 === 1) return SIGNATURE_NAMES[signature]
  }
  if (landedFlips > 0 && landedSpins > 0) return 'STELLAR!'
  if (landedFlips + landedSpins > 1) return 'DOUBLE TROUBLE!'
  state.tricks += 1
  if (state.tricks % 2 === 1) return landedFlips > 0 ? 'BACKFLIP!' : '360 SPIN!'
  state.jumps += 1
  return JUMPS[state.jumps % JUMPS.length]
}

function choose(state: Callouts, rider: RiderState, flock: Flock): Callout | null {
  const { z } = rider.position
  const place = passing(state.lastZ, z)
  if (place) return place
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
export function stepCallouts(state: Callouts, rider: RiderState, flock: Flock, tricks: Tricks, dt: number, star: StarId | null = null, smashed = 0, signature: SignatureId | null = null): void {
  state.age += dt
  if (state.showing && state.age > SHOW_SECONDS) state.showing = null
  const trick = praiseTrick(state, tricks, signature)
  const found = star === 'tape' ? 'MIXTAPE!' : star === 'penguins' ? 'ALL STARS!' : null
  const blast = smashed > state.smashed ? 'BOOYAH!' : null
  const next = trick ?? found ?? blast ?? choose(state, rider, flock)
  state.smashed = smashed
  state.lastZ = rider.position.z
  state.following = flock.following
  // One at a time: a pile of words is just noise. A trick or a star is always worth a word.
  if (next === null || (state.showing && trick === null && found === null)) return
  state.forTrick = trick !== null
  state.showing = next
  state.age = 0
  state.count += 1
}
