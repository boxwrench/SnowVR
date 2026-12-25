import type { Object3D } from 'three'

/** Hand position in metres, in a frame that travels with the player. -Z is ahead. */
export interface GestureSample {
  held: boolean
  tracked: boolean
  x: number
  y: number
  z: number
}

export interface GestureState {
  phase: 'idle' | 'casting' | 'spent'
  /** Strongest answer given so far in this pull. */
  strength: number
  startY: number
  startZ: number
  lastX: number
  lastY: number
  lastZ: number
}

/** Metres of sweep that take a cast to full strength. */
const FULL_SWEEP = 0.35
/** Strength of a trigger pull before the hand has moved. */
export const PLAIN_PULL = 0.6
/** Metres in one frame beyond which tracking must have jumped. */
const JUMP = 0.4

export function createGesture(): GestureState {
  return { phase: 'idle', strength: 0, startY: 0, startZ: 0, lastX: 0, lastY: 0, lastZ: 0 }
}

/**
 * Whether a controller's position is known right now. A connected controller
 * that is out of sight keeps its last position, and only a parent says so.
 */
export function isTracked(controller: Object3D | undefined): boolean {
  if (!controller) return false
  for (let node: Object3D | null = controller; node; node = node.parent) {
    if ((node as { transformReady?: boolean }).transformReady === false) return false
  }
  return true
}

/** Lets go of any cast. A trigger still held must be released before another. */
export function cancelGesture(state: GestureState, held = false): void {
  if (held || state.phase === 'casting') state.phase = 'spent'
}

/**
 * Answers the hand at once. Returns a cast's strength on the frame the trigger
 * is pulled, again whenever the sweep makes it stronger, and 0 otherwise.
 */
export function stepGesture(state: GestureState, sample: GestureSample, kind: 'raise' | 'push'): number {
  if (!sample.held) {
    state.phase = 'idle'
    return 0
  }
  if (!sample.tracked) state.phase = 'spent'
  if (state.phase === 'spent') return 0

  const starting = state.phase === 'idle'
  if (starting) {
    state.phase = 'casting'
    state.strength = 0
    state.startY = sample.y
    state.startZ = sample.z
  } else if (
    Math.hypot(sample.x - state.lastX, sample.y - state.lastY, sample.z - state.lastZ) > JUMP
  ) {
    state.phase = 'spent'
    return 0
  }
  state.lastX = sample.x
  state.lastY = sample.y
  state.lastZ = sample.z

  const moved = kind === 'raise' ? sample.y - state.startY : state.startZ - sample.z
  const swept = Math.max(0, Math.min(1, moved / FULL_SWEEP))
  const strength = PLAIN_PULL + (1 - PLAIN_PULL) * swept
  if (strength <= state.strength) return 0
  state.strength = strength
  return strength
}
