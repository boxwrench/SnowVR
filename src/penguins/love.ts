/** Every penguin a rider can bring home. */
export const FULL_FLOCK = 12
export const STRANDS = 4
const GROW_SECONDS = 0.8
const PULSE_SECONDS = 1.4

/** What the rescued penguins give back: speed, height, and a trail of light. */
export interface Love {
  /** 0 alone, 1 with the whole flock. */
  level: number
  /** 1 as somebody joins, fading to 0. */
  pulse: number
  following: number
}

export function createLove(): Love {
  return { level: 0, pulse: 0, following: 0 }
}

/** Call once per frame with the number of penguins following. */
export function stepLove(love: Love, following: number, dt: number): void {
  love.pulse = following > love.following ? 1 : Math.max(0, love.pulse - dt / PULSE_SECONDS)
  love.following = following
  love.level += (Math.min(1, following / FULL_FLOCK) - love.level) * (1 - Math.exp(-dt / GROW_SECONDS))
}

/** How brightly one strand of the trail shines, 0 to 1: each group of three lights the next. */
export function strandGlow(level: number, strand: number): number {
  return Math.max(0, Math.min(1, level * STRANDS - strand))
}
