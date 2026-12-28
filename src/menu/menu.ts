import { CHARACTERS, type Character } from '../character/characters'
import { type Level, type LevelId, LEVELS, levelOf } from '../levels/levels'
import { createProgress, isOpen, isUnlocked, type Progress, riderOf } from '../levels/progress'
import type { Spot } from '../levels/spots'
import type { EffectId } from '../lab/snowLab'
import type { StarId } from '../quests/stars'
import type { PowerId } from '../snow/snowShape'
import type { ComfortId } from '../xr/comfort'

export const PAGES = ['title', 'levels', 'characters', 'help', 'results', 'spots', 'comfort', 'snow'] as const
export type Page = typeof PAGES[number]

/** What the run just finished brought. */
export interface News {
  readonly power: PowerId | null
  readonly opened: LevelId | null
  /** Stars held on this level now. */
  readonly earned: readonly StarId[]
  /** Somebody new to ride as. */
  readonly rider: Character | null
}

export interface MenuState {
  readonly page: Page
  readonly progress: Progress
  /** The level being ridden, or ridden last. */
  readonly level: LevelId
  /** True when a run is waiting behind the menu. */
  readonly canResume: boolean
  /** Being prepared. */
  readonly loading: LevelId | null
  readonly news: News | null
  /** Playtest mode: a level opens a list of places in it to go straight to. */
  readonly testing: boolean
  /** Frame times are shown while riding. */
  readonly numbers: boolean
  /** How the view turns in a headset. */
  readonly comfort: ComfortId
  /** Playtest mode: the better-snow ideas being tried. */
  readonly snow: readonly EffectId[]
}

export type MenuAction =
  | { readonly type: 'page'; readonly page: Page }
  | { readonly type: 'play'; readonly level: LevelId; readonly from?: Spot }
  | { readonly type: 'spots'; readonly level: LevelId }
  | { readonly type: 'numbers' }
  | { readonly type: 'comfort'; readonly comfort: ComfortId }
  | { readonly type: 'snow'; readonly what: EffectId | 'all' | 'none' }
  | { readonly type: 'ride'; readonly character: string }
  | { readonly type: 'resume' }

export function createMenu(progress: Progress = createProgress(), testing = false): MenuState {
  return { page: 'title', progress, level: 'mountain', canResume: false, loading: null, news: null, testing, numbers: false, comfort: 'smooth', snow: [] }
}

/** What the big Play button starts. */
export function suggestedLevel(progress: Progress): LevelId {
  const open = LEVELS.filter((level) => level.id !== 'mountain' && isOpen(progress, level))
  return (open.find(({ id }) => !progress.finished.includes(id)) ?? open[open.length - 1]).id
}

export interface LevelCard {
  readonly level: Level
  readonly stars: readonly StarId[]
  /** Why it cannot be played, or null. */
  readonly locked: string | null
}

export function levelCards(progress: Progress): LevelCard[] {
  return LEVELS.map((level) => ({
    level,
    stars: progress.stars[level.id] ?? [],
    locked: isOpen(progress, level) ? null
      : level.course === null ? 'Coming soon'
        : `Finish ${levelOf(level.after!).name} first`,
  }))
}

/** What choosing a level does. */
export function openLevel({ testing }: Pick<MenuState, 'testing'>, level: LevelId): MenuAction {
  return testing ? { type: 'spots', level } : { type: 'play', level }
}

export interface CharacterCard {
  readonly character: Character
  readonly locked: string | null
  readonly riding: boolean
}

export function characterCards(progress: Progress): CharacterCard[] {
  return CHARACTERS.map((character) => ({
    character,
    locked: !isUnlocked(progress, character) ? `${character.stars} stars` : character.model ? null : 'Coming soon',
    riding: character === riderOf(progress),
  }))
}

export const COMFORT_WORDS = 'If turning makes you queasy in VR, pick a gentler view. You can change it any time.'

export const SNOW_WORDS = 'Pick one or mix them, then ride. Flip to today’s snow and back: B key, or press in the right stick.'

/** What there is to do, for either pair of hands. */
export const HELP: readonly (readonly [string, string, string])[] = [
  ['Ride and steer', 'Left stick', 'W A S D or arrows'],
  ['Jump', 'A button', 'J'],
  ['Boost', 'Left trigger or grip', 'Space'],
  ['Flip in the air', 'Left trigger', 'Space'],
  ['Spin in the air', 'Left grip', 'Q'],
  ['Use your power', 'Right trigger (sweep up for more)', 'Click, or E'],
  ['Pick a power', 'Right stick', '1 to 4'],
  ['Menu', 'X or Y', 'Escape'],
  ['Music on or off', '', 'M'],
]
