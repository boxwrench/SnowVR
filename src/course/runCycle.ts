import { COURSE } from './courseProfile'

const REST_SECONDS = 6
/** Ignores a boost still held from the ride in. */
const SKIP_AFTER_SECONDS = 1.2
const FADE_SECONDS = 0.6

export interface RunCycle {
  phase: 'riding' | 'arrived' | 'fadingOut' | 'fadingIn'
  elapsed: number
  /** Whiteness of the veil over the view, 0 to 1. */
  opacity: number
  /** True for the single step on which the rider should return to the top. */
  restartNow: boolean
}

export function createRunCycle(): RunCycle {
  return { phase: 'riding', elapsed: 0, opacity: 0, restartNow: false }
}

function enter(cycle: RunCycle, phase: RunCycle['phase']): void {
  cycle.phase = phase
  cycle.elapsed = 0
}

/** Rest at the village, fade to white, and start again from the top. */
export function stepRunCycle(cycle: RunCycle, dt: number, riderZ: number, skip: boolean): void {
  cycle.restartNow = false
  cycle.elapsed += dt
  if (cycle.phase === 'riding') {
    cycle.opacity = 0
    if (riderZ >= COURSE.finishZ) enter(cycle, 'arrived')
  } else if (cycle.phase === 'arrived') {
    if (cycle.elapsed >= REST_SECONDS || (skip && cycle.elapsed >= SKIP_AFTER_SECONDS)) {
      enter(cycle, 'fadingOut')
    }
  } else if (cycle.phase === 'fadingOut') {
    cycle.opacity = Math.min(1, cycle.elapsed / FADE_SECONDS)
    if (cycle.opacity === 1) {
      cycle.restartNow = true
      enter(cycle, 'fadingIn')
    }
  } else {
    cycle.opacity = Math.max(0, 1 - cycle.elapsed / FADE_SECONDS)
    if (cycle.opacity === 0) enter(cycle, 'riding')
  }
}
