import { existsSync, readdirSync, statSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { MUSIC, SOUNDS } from './AudioDirector'

describe('sound files', () => {
  it('all exist, and are small enough to download on a headset', () => {
    for (const file of [...Object.values(SOUNDS).flatMap(({ files }) => files), ...Object.values(MUSIC).map(({ file }) => file)]) {
      expect(existsSync(`public/audio/${file}.mp3`), file).toBe(true)
    }
    const total = readdirSync('public/audio').reduce((sum, file) => sum + statSync(`public/audio/${file}`).size, 0)
    expect(total).toBeLessThan(3_000_000)
  })
})
