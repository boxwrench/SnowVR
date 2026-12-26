import { existsSync, readFileSync, statSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CHARACTERS } from './characters'

/** What is served to a headset for each rider. */
describe('character files', () => {
  it.each(CHARACTERS.filter(({ model }) => model))('has a small model and a card for $name', ({ id, model, stars }) => {
    const file = `public/models/${model}`
    expect(statSync(file).size).toBeLessThan(2.4e6)
    const bytes = readFileSync(file)
    const { meshes, accessors } = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)))
    const triangles = meshes.flatMap(({ primitives }) => primitives)
      .reduce((sum, { indices, attributes }) => sum + accessors[indices ?? attributes.POSITION].count / 3, 0)
    expect(triangles).toBeLessThan(40000)
    expect(existsSync(`public/title/${id}-lit.webp`)).toBe(true)
    if (stars > 0) expect(existsSync(`public/title/${id}.webp`)).toBe(true)
  })
})
