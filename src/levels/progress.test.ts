import { describe, expect, it } from 'vitest'
import { CHARACTERS } from '../character/characters'
import { LEVELS } from './levels'
import {
  chooseRider, createProgress, earnStar, finishLevel, isOpen, isUnlocked, learnedPowers, loadProgress, newRider, nextLevel, riderOf, saveProgress, starCount,
} from './progress'

const storage = (start?: string) => {
  let value = start ?? null
  return { getItem: () => value, setItem: (_: string, next: string) => { value = next } }
}
const level = (id: string) => LEVELS.find((one) => one.id === id)!

describe('progress', () => {
  it('starts with the first level and the free ride', () => {
    const open = LEVELS.filter((one) => isOpen(createProgress(), one)).map(({ id }) => id)
    expect(open).toEqual(['bowl', 'mountain'])
  })

  it('opens the next level when one is finished, but never one that is not built', () => {
    const progress = finishLevel(createProgress(), 'bowl')
    expect(isOpen(progress, level('woods'))).toBe(true)
    expect(nextLevel(progress, 'bowl')?.id).toBe('woods')
    const further = finishLevel(progress, 'woods')
    expect(nextLevel(further, 'woods')?.id).toBe('canyon')
    const furthest = finishLevel(further, 'canyon')
    expect(nextLevel(furthest, 'canyon')?.id).toBe('glacier')
    const unbuilt = LEVELS.filter(({ course }) => course === null)
    for (const one of unbuilt) expect(isOpen(finishLevel(furthest, one.after!), one)).toBe(false)
    expect(nextLevel(further, 'mountain')).toBeNull()
  })

  it('teaches a power with each level, and keeps it', () => {
    const fresh = createProgress()
    expect(learnedPowers(fresh, 'bowl')).toEqual(['raise'])
    expect(learnedPowers(fresh, 'mountain')).toEqual(['raise', 'push', 'carve', 'freeze'])
    const further = finishLevel(fresh, 'bowl')
    expect(learnedPowers(further, 'woods')).toEqual(['raise', 'freeze'])
    expect(learnedPowers(further, 'bowl')).toEqual(['raise', 'freeze'])
    expect(learnedPowers(finishLevel(further, 'woods'), 'canyon')).toEqual(['raise', 'push', 'freeze'])
  })

  it('opens the finale after the glacier, with every power', () => {
    expect(isOpen(createProgress(), level('monster'))).toBe(false)
    expect(isOpen({ finished: ['glacier'], stars: {} }, level('monster'))).toBe(true)
    expect(learnedPowers({ finished: ['bowl', 'woods', 'canyon', 'glacier'], stars: {} }, 'monster')).toHaveLength(4)
  })

  it('counts each star once, and leaves the old progress alone', () => {
    const fresh = createProgress()
    const once = earnStar(fresh, 'bowl', 'tape')
    expect(starCount(once)).toBe(1)
    expect(starCount(fresh)).toBe(0)
    expect(earnStar(once, 'bowl', 'tape')).toBe(once)
    expect(finishLevel(finishLevel(once, 'bowl'), 'bowl').finished).toEqual(['bowl'])
  })

  it('is there again next time', () => {
    const box = storage()
    const progress = earnStar(finishLevel(createProgress(), 'bowl'), 'bowl', 'trick')
    saveProgress(progress, box)
    expect(loadProgress(box)).toEqual(progress)
  })

  it.each([
    'not json', 'null', '[]', '{"finished":7}', '{"finished":["nowhere"],"stars":{"bowl":"x"}}',
  ])('starts over rather than break on %s', (saved) => {
    expect(loadProgress(storage(saved))).toEqual(createProgress())
  })

  it('works where nothing can be stored', () => {
    const broken = { getItem: () => { throw new Error('no') }, setItem: () => { throw new Error('no') } }
    expect(loadProgress(broken)).toEqual(createProgress())
    expect(() => saveProgress(createProgress(), broken)).not.toThrow()
  })
})

describe('characters', () => {
  it('start with the penguin, and the rest cost more and more stars', () => {
    expect(isUnlocked(createProgress(), CHARACTERS[0])).toBe(true)
    const costs = CHARACTERS.map(({ stars }) => stars)
    expect(costs).toEqual([...costs].sort((a, b) => a - b))
    expect(costs.at(-1)).toBeLessThanOrEqual(LEVELS.length * 3)
    expect(isUnlocked(createProgress(), CHARACTERS[1])).toBe(false)
  })

  it('can be chosen once unlocked, and are still chosen next time', () => {
    const fresh = createProgress()
    expect(riderOf(fresh).id).toBe('penguin')
    expect(chooseRider(fresh, 'fox')).toBe(fresh)
    const two = earnStar(earnStar(fresh, 'bowl', 'tape'), 'bowl', 'trick')
    expect(chooseRider(two, 'nobody')).toBe(two)
    const chosen = chooseRider(two, 'fox')
    expect(riderOf(chosen).id).toBe('fox')
    const box = storage()
    saveProgress(chosen, box)
    expect(riderOf(loadProgress(box)).id).toBe('fox')
    // Without the stars, a save does not count.
    expect(riderOf(loadProgress(storage('{"rider":"fox"}'))).id).toBe('penguin')
  })

  it('are announced when a run unlocks them', () => {
    const one = earnStar(createProgress(), 'bowl', 'tape')
    const two = earnStar(one, 'bowl', 'trick')
    expect(newRider(createProgress(), one)).toBeNull()
    expect(newRider(one, two)?.id).toBe('fox')
    expect(newRider(two, two)).toBeNull()
  })

  it('can all be unlocked with the levels there are, once they are made', () => {
    const stars = 3 * LEVELS.filter(({ course }) => course).length
    for (const { kind, model, stars: needed } of CHARACTERS) if (model) expect(needed, kind).toBeLessThan(stars)
  })

  it('never let a character be chosen who has no model', () => {
    const levels = LEVELS.map(({ id }) => id)
    const rich = levels.reduce((all, id) => earnStar(earnStar(earnStar(all, id, 'tape'), id, 'trick'), id, 'penguins'), createProgress())
    for (const { id, model } of CHARACTERS) expect(riderOf(chooseRider(rich, id)).id).toBe(model ? id : 'penguin')
  })
})
