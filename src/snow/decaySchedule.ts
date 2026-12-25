/** Raised snow lost per second, per unit of wind decay. */
export const RAISED_SNOW_DECAY_PER_SECOND = 0.02

const SURFACE_INTERVAL = 0.1
const RAISED_INTERVAL = 2

/** Seconds of decay to apply this frame. Zero on most frames. */
export interface DecaySchedule {
  /** For trench refill and drying. */
  surfaceSeconds: number
  /** For raised snow, which wears away far more slowly. */
  raisedSeconds: number
  surfaceElapsed: number
  raisedElapsed: number
}

export function createDecaySchedule(): DecaySchedule {
  return { surfaceSeconds: 0, raisedSeconds: 0, surfaceElapsed: 0, raisedElapsed: 0 }
}

/**
 * Saves up slow decay and applies it in steps large enough to store.
 *
 * The snow texture holds 16-bit floats. A per-frame change smaller than their
 * spacing is rounded, and GPUs that round down lost a full step every frame:
 * mountains faded from view in half a minute while still solid to ride.
 */
export function stepDecaySchedule(schedule: DecaySchedule, dt: number): void {
  schedule.surfaceSeconds = 0
  schedule.raisedSeconds = 0
  schedule.surfaceElapsed += dt
  schedule.raisedElapsed += dt
  if (schedule.surfaceElapsed >= SURFACE_INTERVAL) {
    schedule.surfaceSeconds = schedule.surfaceElapsed
    schedule.surfaceElapsed = 0
  }
  if (schedule.raisedElapsed >= RAISED_INTERVAL) {
    schedule.raisedSeconds = schedule.raisedElapsed
    schedule.raisedElapsed = 0
  }
}
