import type { SnowLab } from '../lab/snowLab'
import type { PowerId } from '../snow/snowShape'

export interface SnowTestHook {
  /** Simulated seconds, so tests wait on progress rather than wall time. */
  gameTime(): number
  /** World x and z of the most recent snow brush. */
  brushPosition(): [number, number]
  /** Deformation height in metres as drawn (gpu) and as ridden (cpu). */
  sampleSnow(x: number, z: number): { gpu: number; cpu: number; ice: number }
  /** Starts a shape growing, bypassing aim and gesture. */
  cast(kind: PowerId, x: number, z: number, heading: number, strength: number): void
  /** Where a ground point appears, as fractions of the frame from the top left. */
  screenPosition(x: number, z: number): [number, number]
  /** Runs both snow simulations forward at 72 Hz without drawing frames. */
  settle(seconds: number): void
  /** Puts the rider at rest somewhere on the run. */
  teleport(x: number, z: number): void
  rider(): { position: number[]; speed: number; heading: number; grounded: boolean }
  /** Which way a headset's view faces, how white it is, and where the player's floor is. */
  view(): { yaw: number; veil: number; position: number[] }
  /** Penguins rescued so far this run. */
  followers(): number
  /** The level being ridden, and whether a menu is closed. */
  level(): { level: string; playing: boolean }
  /** Stars kept so far on this level. */
  stars(): readonly string[]
  /** Rolling boulders: where each is, and how many were blasted or hit the rider. */
  rollers(): { smashed: number; bumps: number; places: { stage: string; at: number[] }[] }
  /** What the snow monster is up to. */
  chase(): { stage: string; gap: number; danger: number; catches: number; hits: number }
  /** How much the rescued penguins help, 0 to 1. */
  love(): number
  /** The arrow to the hidden tape: which way, how much of it shows, and how close the tape is. */
  pointer(): { yaw: number; size: number; near: number }
  /** The words popping up right now, if any. */
  callout(): string | null
  /** What the player hears: files ready, effects started, and music levels. */
  sounds(): { state: string; ready: number; started: number; music: { ride: number; village: number } }
  /** Playtest mode: which better-snow ideas are in view, and what each side costs. */
  snowLab(): SnowLab
  /** The riding line's x at a distance down the run. */
  lineAt(z: number): number
}

declare global {
  interface Window {
    __snowvr?: SnowTestHook
  }
}

/**
 * Exposes game state to the browser test. Active only with `?dev=1`. Each
 * component adds the parts it owns and removes them when it unmounts.
 */
export function installTestHook(part: Partial<SnowTestHook>): () => void {
  if (new URLSearchParams(window.location.search).get('dev') !== '1') return () => {}
  window.__snowvr = Object.assign(window.__snowvr ?? {}, part) as SnowTestHook
  return () => {
    for (const key of Object.keys(part) as (keyof SnowTestHook)[]) {
      if (window.__snowvr?.[key] === part[key]) delete (window.__snowvr as Partial<SnowTestHook>)[key]
    }
  }
}
