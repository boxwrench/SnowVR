import type { LevelId } from './levels'

/** One ride from the top. A new one, even on the same level, has a new count. */
export interface Run {
  readonly level: LevelId
  readonly count: number
}
