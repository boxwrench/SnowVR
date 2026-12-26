import type { GameWorld } from '../game/gameWorld'
import type { SoundName } from './AudioDirector'

/** What was already heard, so each thing is heard once. */
export interface Listener {
  casts: number
  callouts: number
  following: number
  cheers: number
  /** Rolling boulders that came down, and that hit the rider. */
  /** Roars of the snow monster, and the riders it swallowed. */
  roars: number
  catches: number
  thuds: number
  bumps: number
  welcomed: boolean
  eagleIn: number
  sealIn: number
}

const WELCOME = 418
const SEALS = [408, 470] as const
/** Seconds in the air before a landing makes a thump. */
const SMALL_HOP = 0.25

export function createListener({ callouts, caster, flock, rollers, chase }: GameWorld): Listener {
  return {
    casts: caster.casts,
    callouts: callouts.count,
    following: flock.following,
    cheers: flock.cheers,
    roars: chase.roars,
    catches: chase.catches,
    thuds: rollers.thuds,
    bumps: rollers.bumps,
    welcomed: false,
    eagleIn: 14,
    sealIn: 1,
  }
}

/** Turns what happened this frame into sounds. Call after everything has moved. */
export function listen(
  listener: Listener,
  { callouts, caster, flock, rider, rollers, chase }: GameWorld,
  dt: number,
  play: (name: SoundName, volume?: number) => void,
): void {
  if (caster.casts !== listener.casts) play(caster.lastPower)
  listener.casts = caster.casts

  if (rider.event === 'land' && rider.airTime > SMALL_HOP) play('land', Math.min(1, 0.3 + rider.airTime * 0.6))
  if (rider.event === 'fall') play('fall')
  if (chase.catches > listener.catches) play('burp')
  else if (chase.roars > listener.roars) play('roar', chase.stage === 'chasing' ? 0.55 + chase.danger * 0.45 : 1)
  listener.catches = chase.catches
  listener.roars = chase.roars
  if (rollers.bumps > listener.bumps) play('land')
  else if (rollers.thuds > listener.thuds) play('land', 0.6)
  listener.bumps = rollers.bumps
  listener.thuds = rollers.thuds
  if (callouts.count !== listener.callouts) play('sparkle')
  listener.callouts = callouts.count

  if (flock.following > listener.following) play('join')
  listener.following = flock.following
  if (flock.cheers !== listener.cheers) play('cheer')
  listener.cheers = flock.cheers

  const { z } = rider.position
  if (z > WELCOME && !listener.welcomed) {
    listener.welcomed = true
    play('cheer')
  } else if (z < 100) {
    listener.welcomed = false
  }

  listener.eagleIn -= dt
  if (listener.eagleIn < 0) {
    listener.eagleIn = 22 + Math.random() * 14
    play('eagle')
  }
  if (z > SEALS[0] && z < SEALS[1]) {
    listener.sealIn -= dt
    if (listener.sealIn < 0) {
      listener.sealIn = 5 + Math.random() * 5
      play('seal')
    }
  }
}
