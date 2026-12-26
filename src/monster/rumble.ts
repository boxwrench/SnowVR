import type { Chase } from './chase'

export interface Rumble {
  /** Seconds to the next beat. */
  wait: number
  catches: number
}

const FELT_FROM = 0.35

export function createRumble(): Rumble {
  return { wait: 0, catches: 0 }
}

/** A heartbeat in the controllers as the avalanche comes near. Returns the strength of a pulse to give now, or 0. */
export function stepRumble(rumble: Rumble, { danger, catches }: Pick<Chase, 'danger' | 'catches' | 'roars'>, dt: number): number {
  const caught = catches > rumble.catches
  rumble.catches = catches
  if (caught) return 1
  rumble.wait -= dt
  if (danger < FELT_FROM || rumble.wait > 0) return 0
  rumble.wait = 0.75 - danger * 0.45
  return 0.1 + danger * 0.5
}
