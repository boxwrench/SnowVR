import { type CourseId } from '../course/courses'
import type { PowerId } from '../snow/snowShape'

export type LevelId = CourseId | 'canyon' | 'glacier' | 'monster'

/** What a level's trick star asks for, landed in one jump. */
export interface TrickQuest {
  readonly flips: number
  readonly spins: number
  readonly words: string
}

export interface Level {
  readonly id: LevelId
  readonly name: string
  readonly words: string
  /** Learned here, and kept from then on. The free ride lends all of them. */
  readonly teaches: PowerId | null
  /** Finish this one first. */
  readonly after: LevelId | null
  /** Null until it is built. */
  readonly course: CourseId | null
  readonly trick: TrickQuest
}

export const LEVELS: readonly Level[] = [
  {
    id: 'bowl', name: 'Powder Bowl', words: 'Big jumps and bigger air', teaches: 'raise', after: null, course: 'bowl',
    trick: { flips: 1, spins: 0, words: 'Land a backflip' },
  },
  {
    id: 'woods', name: 'Pillow Woods', words: 'Deep snow and rivers to freeze', teaches: 'freeze', after: 'bowl', course: 'woods',
    trick: { flips: 0, spins: 1, words: 'Land a 360 spin' },
  },
  {
    id: 'canyon', name: 'Boulder Canyon', words: 'Blast through the walls', teaches: 'push', after: 'woods', course: null,
    trick: { flips: 2, spins: 0, words: 'Land a double backflip' },
  },
  {
    id: 'glacier', name: 'Glacier Gulch', words: 'Carve the ice bends', teaches: 'carve', after: 'canyon', course: null,
    trick: { flips: 0, spins: 2, words: 'Land a double spin' },
  },
  {
    id: 'monster', name: 'The Snow Monster', words: 'Outrun a living avalanche', teaches: null, after: 'glacier', course: null,
    trick: { flips: 1, spins: 1, words: 'Land a flip and a spin together' },
  },
  {
    id: 'mountain', name: 'The Big Mountain', words: 'Free ride with every power', teaches: null, after: null, course: 'mountain',
    trick: { flips: 1, spins: 1, words: 'Land a flip and a spin together' },
  },
]

export function levelOf(id: LevelId): Level {
  return LEVELS.find((level) => level.id === id)!
}
