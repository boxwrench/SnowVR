import * as THREE from 'three'
import { COURSE, gullyCentre } from '../course/courseProfile'
import { type LevelId, levelOf, type TrickQuest } from '../levels/levels'
import type { Flock } from '../penguins/flock'
import { FULL_FLOCK } from '../penguins/love'
import type { RiderState } from '../ride/riderMotion'
import type { Tricks } from '../tricks/tricks'
import type { StarId } from './stars'

/** How the current run is going. */
export interface Quests {
  readonly earned: Set<StarId>
  /** Earned in this very frame. */
  fresh: StarId | null
  trick: TrickQuest
}

const REACH = 2.6
/** The tape floats at about the height of a rider's chest. */
export const TAPE_HEIGHT = 1.2

export function createQuests(): Quests {
  return { earned: new Set(), fresh: null, trick: levelOf('mountain').trick }
}

export function resetQuests(quests: Quests, level: LevelId): void {
  quests.earned.clear()
  quests.fresh = null
  quests.trick = levelOf(level).trick
}

type HeightAt = (x: number, z: number) => number

export function placeTape(heightAt: HeightAt, out: THREE.Vector3): THREE.Vector3 {
  const { x, z } = COURSE.tape
  const at = gullyCentre(z) + x
  return out.set(at, heightAt(at, z) + TAPE_HEIGHT, z)
}

const tape = new THREE.Vector3()

/** Call once per frame, after the rider, the tricks and the penguins have moved. At most one star a frame. */
export function stepQuests(quests: Quests, rider: RiderState, flock: Flock, tricks: Tricks, heightAt: HeightAt): void {
  const { earned, trick } = quests
  quests.fresh = null
  const done: Record<StarId, () => boolean> = {
    penguins: () => flock.following >= FULL_FLOCK,
    trick: () => tricks.landedFlips >= trick.flips && tricks.landedSpins >= trick.spins,
    tape: () => {
      placeTape(heightAt, tape)
      const { x, y, z } = rider.position
      return Math.hypot(tape.x - x, tape.y - TAPE_HEIGHT / 2 - y, tape.z - z) < REACH
    },
  }
  for (const star of ['trick', 'tape', 'penguins'] as const) {
    if (earned.has(star) || !done[star]()) continue
    earned.add(star)
    quests.fresh = star
    return
  }
}
