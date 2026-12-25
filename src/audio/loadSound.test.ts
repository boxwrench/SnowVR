import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadSound } from './loadSound'

afterEach(() => vi.unstubAllGlobals())

describe('loading a sound', () => {
  it('always asks the site whether a saved copy is still the latest', async () => {
    const fetch = vi.fn(() => Promise.resolve(new Response('sound')))
    vi.stubGlobal('fetch', fetch)
    expect((await loadSound('ride')).byteLength).toBe(5)
    expect(fetch).toHaveBeenCalledWith(expect.stringMatching(/audio\/ride\.mp3$/), { cache: 'no-cache' })
  })

  it('fails when the file is missing', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(new Response('', { status: 404 })))
    await expect(loadSound('ride')).rejects.toThrow('404')
  })
})
