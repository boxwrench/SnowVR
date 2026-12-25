import type { PowerId } from '../snow/snowShape'

/** What the penguin shows while a power flows through them. */
export interface Glow {
  power: PowerId
  /** 1 when a power has just been used, 0 when nothing shows. */
  energy: number
  /** Seconds since it flared up. */
  age: number
  casts: number
}

const LASTS = 0.9
/** Pieces of one stroke come closer together than this. */
const SAME_STROKE = 0.35

export function createGlow(): Glow {
  return { power: 'raise', energy: 0, age: 0, casts: 0 }
}

/** Call once per frame. */
export function stepGlow(
  glow: Glow,
  { casts, lastPower }: { readonly casts: number; readonly lastPower: PowerId },
  fallen: boolean,
  dt: number,
): void {
  glow.age += dt
  glow.energy = fallen ? 0 : Math.max(0, glow.energy - dt / LASTS)
  if (casts === glow.casts) return
  glow.casts = casts
  if (fallen) return
  const painted = lastPower === 'carve' || lastPower === 'freeze'
  const goesOn = painted && lastPower === glow.power && glow.energy > 1 - SAME_STROKE / LASTS
  if (!goesOn) glow.age = 0
  glow.power = lastPower
  glow.energy = 1
}
