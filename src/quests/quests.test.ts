import { describe, expect, it } from 'vitest'
import { courseHeight, gullyCentre } from '../course/courseProfile'
import { BOWL, MOUNTAIN } from '../course/courses'
import { createFlock } from '../penguins/flock'
import { createRider } from '../ride/riderMotion'
import { createTricks } from '../tricks/tricks'
import { createQuests, resetQuests, stepQuests } from './quests'

function game(level: 'bowl' | 'mountain' = 'mountain') {
  const quests = createQuests()
  resetQuests(quests, level)
  const rider = createRider()
  const flock = createFlock(() => 0)
  const tricks = createTricks()
  const step = () => stepQuests(quests, rider, flock, tricks, courseHeight)
  return { quests, rider, flock, tricks, step }
}

describe('quests', () => {
  it('give a star for the whole flock, once', () => {
    const { quests, flock, step } = game()
    flock.following = 11
    step()
    expect(quests.fresh).toBeNull()
    flock.following = 12
    step()
    expect(quests.fresh).toBe('penguins')
    step()
    expect(quests.fresh).toBeNull()
    expect(quests.earned.has('penguins')).toBe(true)
  })

  it('ask for a different trick on each level', () => {
    const land = (level: 'bowl' | 'mountain', flips: number, spins: number) => {
      const { quests, tricks, step } = game(level)
      Object.assign(tricks, { landedFlips: flips, landedSpins: spins })
      step()
      return quests.earned.has('trick')
    }
    expect(land('bowl', 1, 0)).toBe(true)
    expect(land('bowl', 0, 2)).toBe(false)
    expect(land('mountain', 1, 0)).toBe(false)
    expect(land('mountain', 1, 1)).toBe(true)
  })

  it('give the tape to whoever rides up to it, or jumps through it', () => {
    const { quests, rider, step } = game()
    const { x, z } = MOUNTAIN.tape
    const tapeX = gullyCentre(z) + x
    rider.position.set(tapeX - 6, courseHeight(tapeX - 6, z), z)
    step()
    expect(quests.earned.has('tape')).toBe(false)
    rider.position.set(tapeX - 1.5, courseHeight(tapeX - 1.5, z) + 1.5, z)
    step()
    expect(quests.fresh).toBe('tape')
  })

  it('start afresh on each run', () => {
    const { quests, flock, step } = game()
    flock.following = 12
    step()
    resetQuests(quests, 'bowl')
    expect(quests.earned.size).toBe(0)
    expect(BOWL.tape).not.toEqual(MOUNTAIN.tape)
  })
})
