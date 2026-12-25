import { describe, expect, it } from 'vitest'
import { createNoiseLayer, gradientNoise3D } from './terrainMath'

describe('a noise layer', () => {
  it('matches the full noise exactly, walking or leaping', () => {
    for (const y of [0.5, 3.7, 9.6]) {
      const layer = createNoiseLayer(y)
      for (let i = 0; i < 4000; i += 1) {
        const [x, z] = i % 2 ? [i * 0.013 - 20, i * 0.007 - 9] : [Math.sin(i) * 90, Math.cos(i * 1.7) * 90]
        expect(layer(x, z)).toBe(gradientNoise3D(x, y, z))
      }
    }
  })
})
