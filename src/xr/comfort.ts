import { stepView, type View } from './chaseCamera'

/** How the view in a headset comes round when the rider turns. People differ in what they can stand. */
export const COMFORTS = [
  { id: 'smooth', name: 'Smooth', words: 'The view swings round behind you as you turn.' },
  { id: 'blink', name: 'Blink', words: 'The view holds still. After a big turn, a soft white blink puts it behind you.' },
  { id: 'steady', name: 'Steady', words: 'The gentlest. The view always faces down the mountain, and only your rider turns.' },
] as const

export type ComfortId = typeof COMFORTS[number]['id']

export function isComfort(value: unknown): value is ComfortId {
  return COMFORTS.some(({ id }) => id === value)
}

const SETTING = 'snowvr-comfort'

export function loadComfort(storage: Pick<Storage, 'getItem'>): ComfortId {
  const saved = storage.getItem(SETTING)
  return isComfort(saved) ? saved : 'smooth'
}

export function saveComfort(comfort: ComfortId, storage: Pick<Storage, 'setItem'>): void {
  storage.setItem(SETTING, comfort)
}

/** Seconds for the white to come and go. */
const CLOSE = 0.12
const OPEN = 0.25
/** The rider can turn this far out of the view before it is worth a blink. */
const WORTH_IT = 0.6
/** By now the rider is coming straight at the viewer, so the view does not wait for the turn to end. */
const TOO_FAR = 2.7
/** A turn is over once the rider has held a line for this long, turning slower than this. */
const HELD = 0.35
const HOLDING = 0.5
/** Least seconds from one blink to the next. */
const APART = 1
/** Radians per second: too slow to feel as turning. */
const DRIFT = 0.1

/**
 * Turns the view the way the player finds comfortable. True on the frame it jumps, when the
 * camera has to be put in its new place at once. The frame before a jump is always fully white.
 */
export function stepComfortView(view: View, heading: number, playing: boolean, comfort: ComfortId, dt: number): boolean {
  const turned = Math.abs(Math.atan2(Math.sin(heading - view.heading), Math.cos(heading - view.heading)))
  view.heading = heading
  view.held = turned > HOLDING * dt ? 0 : view.held + dt
  view.sinceJump += dt

  if (comfort === 'smooth') {
    view.closing = false
    view.veil = Math.max(0, view.veil - dt / OPEN)
    stepView(view, heading, dt)
    return false
  }

  view.rate = 0
  const goal = comfort === 'steady' ? 0 : heading
  if (view.closing) {
    if (view.veil >= 1) {
      view.yaw = goal
      view.closing = false
      view.sinceJump = 0
      return true
    }
    view.veil = Math.min(1, view.veil + dt / CLOSE)
    return false
  }
  view.veil = Math.max(0, view.veil - dt / OPEN)
  // The menu hangs in front of the view, and must not be moved while it is being read.
  if (!playing) return false

  const off = Math.atan2(Math.sin(goal - view.yaw), Math.cos(goal - view.yaw))
  const over = comfort === 'steady' || view.held >= HELD || Math.abs(off) > TOO_FAR
  if (Math.abs(off) > WORTH_IT && over && view.sinceJump >= APART) view.closing = true
  else view.yaw += Math.max(-DRIFT * dt, Math.min(DRIFT * dt, off))
  return false
}
