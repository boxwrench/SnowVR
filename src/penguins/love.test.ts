import { describe, expect, it } from 'vitest'
import { createLove, FULL_FLOCK, stepLove, strandGlow } from './love'

const DT = 1 / 72
const after = (following: number, seconds: number, love = createLove()) => {
  for (let t = 0; t < seconds; t += DT) stepLove(love, following, DT)
  return love
}

describe('love', () => {
  it('is nothing alone, and full with every penguin home', () => {
    expect(after(0, 3).level).toBe(0)
    expect(after(FULL_FLOCK, 5).level).toBeCloseTo(1, 2)
  })

  it('grows with every penguin', () => {
    const levels = Array.from({ length: FULL_FLOCK + 1 }, (_, i) => after(i, 5).level)
    for (let i = 1; i < levels.length; i += 1) expect(levels[i]).toBeGreaterThan(levels[i - 1] + 0.05)
  })

  it('swells gently instead of jolting the board', () => {
    const love = createLove()
    let last = 0
    for (let t = 0; t < 3; t += DT) {
      stepLove(love, 3, DT)
      expect(love.level - last).toBeLessThan(0.01)
      last = love.level
    }
  })

  it('adds a strand of light for each group of three, and never more than four', () => {
    const lit = (following: number) => {
      const { level } = after(following, 6)
      return [0, 1, 2, 3].filter((strand) => strandGlow(level, strand) > 0.9).length
    }
    expect([0, 3, 6, 9, 12].map(lit)).toEqual([0, 1, 2, 3, 4])
  })
})
