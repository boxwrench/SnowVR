import type { LevelId } from './levels'
import type { Spot } from './spots'

/** One ride from the top. A new one, even on the same level, has a new count. */
export interface Run {
  readonly level: LevelId
  readonly count: number
  /** Begins here and not at the top, in playtest mode. */
  readonly from?: Spot
}
