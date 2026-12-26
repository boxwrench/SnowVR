import { describe, expect, it } from 'vitest'
import { armReach, placeTumble, TUMBLES } from './wave'

const place = (danger: number, gap: number) => Array.from({ length: TUMBLES }, (_, i) => placeTumble(i, { x: 0, z: 100 }, gap, danger, 0, { x: 0, z: 0, lift: 0, size: 0 }))

describe('the wave', () => {
  it('stays out of sight while it is far, and curls into view at both edges as it nears', () => {
    // The camera is about 7 m behind the rider, and sees some 40 degrees to each side.
    const seen = (danger: number, gap: number) => place(danger, gap).filter(({ x, z }) => z > 93 && Math.abs(x) < (z - 93) * 0.8)
    expect(seen(0.05, 46)).toHaveLength(0)
    const near = seen(0.8, 12)
    expect(near.filter(({ x }) => x < 0).length).toBeGreaterThan(3)
    expect(near.filter(({ x }) => x > 0).length).toBeGreaterThan(3)
    expect(armReach(0.9)).toBeGreaterThan(armReach(0.4))
  })

  it('never covers the rider, the way ahead, or the camera', () => {
    for (const danger of [0, 0.3, 0.6, 1]) {
      for (const { x, z, size } of place(danger, 2)) {
        if (z > 88) expect(Math.abs(x) - size * 1.4, `danger ${danger}`).toBeGreaterThan(5)
      }
    }
  })
})
