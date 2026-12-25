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
  phase: 'idle' | 'moving' | 'spent'
  startY: number
  startZ: number
  lastX: number
  lastY: number
  lastZ: number
}

const FULL_SWEEP = 0.5
const STILL = 0.05
const PLAIN_PULL = 0.6
const WEAKEST = 0.35
/** Metres in one frame beyond which tracking must have jumped. */
const JUMP = 0.4

export function createGesture(): GestureState {
  return { phase: 'idle', startY: 0, startZ: 0, lastX: 0, lastY: 0, lastZ: 0 }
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

/** Abandons any cast. A trigger still held must be released before another. */
export function cancelGesture(state: GestureState, held = false): void {
  if (held || state.phase === 'moving') state.phase = 'spent'
}

/** Distance swept so far, as a fraction of a full-strength cast. */
export function gestureProgress(state: GestureState, kind: 'raise' | 'push'): number {
  if (state.phase !== 'moving') return 0
  const moved = kind === 'raise' ? state.lastY - state.startY : state.startZ - state.lastZ
  return Math.max(0, Math.min(1, moved / FULL_SWEEP))
}

/** Returns the strength of a cast on the frame it fires, and 0 on every other. */
export function stepGesture(state: GestureState, sample: GestureSample, kind: 'raise' | 'push'): number {
  if (!sample.tracked) {
    // Checked before release: losing the hand must never look like letting go.
    state.phase = sample.held ? 'spent' : 'idle'
    return 0
  }
  if (state.phase === 'idle') {
    if (!sample.held) return 0
    state.phase = 'moving'
    state.startY = sample.y
    state.startZ = sample.z
  } else if (state.phase === 'spent') {
    if (!sample.held) state.phase = 'idle'
    return 0
  } else if (!sample.held) {
    const progress = gestureProgress(state, kind)
    state.phase = 'idle'
    return progress * FULL_SWEEP < STILL ? PLAIN_PULL : Math.max(WEAKEST, progress)
  } else if (
    Math.hypot(sample.x - state.lastX, sample.y - state.lastY, sample.z - state.lastZ) > JUMP
  ) {
    state.phase = 'spent'
    return 0
  }
  state.lastX = sample.x
  state.lastY = sample.y
  state.lastZ = sample.z
  // A full sweep fires at once, so the snow answers the hand and not the finger.
  if (gestureProgress(state, kind) >= 1) {
    state.phase = 'spent'
    return 1
  }
  return 0
}
