import { type Character, CHARACTERS } from '../character/characters'
import { POWERS } from '../powers/powers'
import { STARS, type StarId } from '../quests/stars'
import type { PowerId } from '../snow/snowShape'
import { type Level, type LevelId, LEVELS } from './levels'

/** What one player has done, on this device. Never changed in place. */
export interface Progress {
  readonly finished: readonly LevelId[]
  readonly stars: Readonly<Partial<Record<LevelId, readonly StarId[]>>>
  /** Id of the character last chosen. */
  readonly rider?: string
}

type Store = Pick<Storage, 'getItem' | 'setItem'>
const KEY = 'snowvr-progress'

export function createProgress(): Progress {
  return { finished: [], stars: {} }
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Keeps whatever still makes sense from an older or damaged save. */
export function loadProgress(store: Store): Progress {
  try {
    const saved: unknown = JSON.parse(store.getItem(KEY) ?? 'null')
    if (!isObject(saved)) return createProgress()
    const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])
    const finished = list(saved.finished)
    const stars = isObject(saved.stars) ? saved.stars : {}
    const progress: { finished: LevelId[]; stars: Partial<Record<LevelId, StarId[]>>; rider?: string } = { finished: [], stars: {} }
    for (const { id } of LEVELS) {
      if (finished.includes(id)) progress.finished.push(id)
      const earned = STARS.filter((star) => list(stars[id]).includes(star))
      if (earned.length > 0) progress.stars[id] = earned
    }
    return typeof saved.rider === 'string' ? chooseRider(progress, saved.rider) : progress
  } catch {
    return createProgress()
  }
}

export function saveProgress(progress: Progress, store: Store): void {
  try {
    store.setItem(KEY, JSON.stringify(progress))
  } catch {
    // Storage can be switched off; progress then lasts until the page closes.
  }
}

export function earnStar(progress: Progress, level: LevelId, star: StarId): Progress {
  const earned = progress.stars[level] ?? []
  if (earned.includes(star)) return progress
  const stars = STARS.filter((one) => one === star || earned.includes(one))
  return { ...progress, stars: { ...progress.stars, [level]: stars } }
}

export function finishLevel(progress: Progress, level: LevelId): Progress {
  if (progress.finished.includes(level)) return progress
  return { ...progress, finished: LEVELS.map(({ id }) => id).filter((id) => id === level || progress.finished.includes(id)) }
}

export function starCount({ stars }: Progress): number {
  return Object.values(stars).reduce((sum, earned) => sum + earned.length, 0)
}

export function isOpen(progress: Progress, { after, course }: Level): boolean {
  return course !== null && (after === null || progress.finished.includes(after))
}

export function nextLevel(progress: Progress, level: LevelId): Level | null {
  return LEVELS.find((one) => one.after === level && isOpen(progress, one)) ?? null
}

/** Powers to use on a level: those learned so far, or all of them on the free ride and for the finale. */
export function learnedPowers(progress: Progress, level: LevelId): PowerId[] {
  const all = POWERS.map(({ id }) => id)
  if (level === 'mountain' || level === 'monster') return all
  const taught = LEVELS.filter((one) => isOpen(progress, one) || one.id === level).map(({ teaches }) => teaches)
  return all.filter((power) => taught.includes(power))
}

export function isUnlocked(progress: Progress, { stars }: Character): boolean {
  return starCount(progress) >= stars
}

/** Changes who is riding, if they are unlocked and have a model. */
export function chooseRider(progress: Progress, id: string): Progress {
  const chosen = CHARACTERS.find((one) => one.id === id)
  if (!chosen || !chosen.model || !isUnlocked(progress, chosen) || riderOf(progress) === chosen) return progress
  return { ...progress, rider: id }
}

export function riderOf({ rider }: Progress): Character {
  return CHARACTERS.find(({ id }) => id === rider) ?? CHARACTERS[0]
}

/** Somebody who can be chosen now and could not before; the last of them, if several. */
export function newRider(before: Progress, after: Progress): Character | null {
  const fresh = CHARACTERS.filter((one) => one.model && isUnlocked(after, one) && !isUnlocked(before, one))
  return fresh[fresh.length - 1] ?? null
}
