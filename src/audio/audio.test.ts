import { afterEach, describe, expect, it, vi } from 'vitest'
import { createGameWorld } from '../game/gameWorld'
import { AudioDirector, MAX_VOICES, MUSIC, type SoundName } from './AudioDirector'
import { createListener, listen } from './listen'

class FakeParam {
  public value = 0
  public setValueAtTime(value: number) { this.value = value }
  public setTargetAtTime(value: number) { this.value = value }
  public linearRampToValueAtTime(value: number) { this.value = value }
  public cancelScheduledValues() {}
}

class FakeNode {
  public readonly gain = new FakeParam()
  public readonly frequency = new FakeParam()
  public readonly Q = new FakeParam()
  public readonly playbackRate = new FakeParam()
  public type = ''
  public buffer: { url?: string; samples?: Float32Array } | null = null
  public loop = false
  public loopStart = 0
  public loopEnd = 0
  public started = false
  public stopped = false
  public onended: (() => void) | null = null
  public connect(next: unknown) { return next }
  public disconnect() {}
  public start() { this.started = true }
  public stop() { this.stopped = true }
}

class FakeContext {
  public readonly sampleRate = 100
  public readonly destination = {}
  public currentTime = 0
  public state = 'running'
  public readonly sources: FakeNode[] = []
  public createGain() { return new FakeNode() }
  public createBiquadFilter() { return new FakeNode() }
  public createBufferSource() {
    const node = new FakeNode()
    this.sources.push(node)
    return node
  }
  public createBuffer() { return { getChannelData: () => new Float32Array(200) } }
  public decodeAudioData({ url }: { url: string }) {
    const samples = Float32Array.from({ length: 2000 }, (_, i) => i / 2000)
    return Promise.resolve({ url, samples, numberOfChannels: 1, sampleRate: 100, length: 2000, duration: 20, getChannelData: () => samples })
  }
  public resume() { this.state = 'running'; return Promise.resolve() }
  public suspend() { this.state = 'suspended'; return Promise.resolve() }
  public close() { this.state = 'closed'; return Promise.resolve() }
  /** Everything audible now, looping noise and music included. */
  public playing() { return this.sources.filter((node) => node.started && !node.stopped) }
}

async function start(load = (url: string) => Promise.resolve({ url } as unknown as ArrayBuffer)) {
  const context = new FakeContext()
  const director = new AudioDirector(() => context as unknown as AudioContext, load)
  await director.unlock()
  return { context, director }
}
const effects = (context: FakeContext) => context.playing().filter((node) => !node.loop)

afterEach(() => vi.restoreAllMocks())

describe('AudioDirector', () => {
  it('makes no sound until the player does something', () => {
    const create = vi.fn()
    const director = new AudioDirector(create, () => Promise.reject(new Error('unused')))
    director.play('land')
    director.update(10, 5, 0)
    expect(create).not.toHaveBeenCalled()
  })

  it('stays silent, without complaint, when files are missing', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { context, director } = await start(() => Promise.reject(new Error('404')))
    director.play('raise')
    director.update(400, 20, 1)
    expect(effects(context)).toHaveLength(0)
    expect(error).not.toHaveBeenCalled()
  })

  it('never plays more than a dozen effects at once, keeping the newest', async () => {
    const { context, director } = await start()
    for (let i = 0; i < 40; i += 1) {
      context.currentTime += 1
      director.play('land')
    }
    expect(effects(context)).toHaveLength(MAX_VOICES)
    expect(context.sources.at(-1)?.stopped).toBe(false)
  })

  it('does not stutter when one event repeats every frame', async () => {
    const { context, director } = await start()
    for (let i = 0; i < 30; i += 1) {
      context.currentTime += 1 / 72
      director.play('freeze')
    }
    expect(effects(context).length).toBeLessThanOrEqual(2)
  })

  it('fades from the ride music to the village music past the chasm, and back', async () => {
    const { director } = await start()
    director.update(100, 10, 0)
    expect(director.musicLevels()).toEqual({ ride: MUSIC.ride.level, village: 0 })
    director.update(343, 10, 0)
    expect(director.musicLevels()).toEqual({ ride: 0, village: MUSIC.village.level })
    director.update(0, 10, 0)
    expect(director.musicLevels()).toEqual({ ride: MUSIC.ride.level, village: 0 })
  })

  it('loops the music without a jump', async () => {
    const { context } = await start()
    const music = context.playing().filter((node) => node.buffer?.url)
    expect(music).toHaveLength(2)
    for (const { buffer, loop, loopStart, loopEnd } of music) {
      expect(loop).toBe(true)
      const last = buffer!.samples![loopEnd * 100 - 1]
      const first = buffer!.samples![loopStart * 100]
      expect(Math.abs(last - first)).toBeLessThan(0.01)
    }
  })

  it('mutes the music but not the effects', async () => {
    const { context, director } = await start()
    director.setMusic(false)
    expect(director.musicLevels()).toEqual({ ride: 0, village: 0 })
    director.play('land')
    expect(effects(context)).toHaveLength(1)
  })

  it('comes back by itself once frames are drawn again after a sleep', async () => {
    const { context, director } = await start()
    director.pause()
    expect(context.state).toBe('suspended')
    director.update(10, 5, 0)
    expect(context.state).toBe('running')
  })

  it('stops everything when the game goes away, even mid-download', async () => {
    const { context, director } = await start()
    director.play('land')
    director.dispose()
    expect(context.playing()).toHaveLength(0)
    expect(context.state).toBe('closed')

    const late = new FakeContext()
    let arrive = () => {}
    const waiting = new Promise<void>((resolve) => { arrive = resolve })
    const slow = new AudioDirector(() => late as unknown as AudioContext,
      (url) => waiting.then(() => ({ url }) as unknown as ArrayBuffer))
    const unlocked = slow.unlock()
    slow.dispose()
    arrive()
    await unlocked
    expect(late.playing()).toHaveLength(0)
  })
})

describe('listening to the game', () => {
  const heard = (change: (world: ReturnType<typeof createGameWorld>) => void) => {
    const world = createGameWorld()
    const listener = createListener(world)
    const sounds: SoundName[] = []
    listen(listener, world, 1 / 72, (name) => sounds.push(name))
    sounds.length = 0
    change(world)
    listen(listener, world, 1 / 72, (name) => sounds.push(name))
    return sounds
  }

  it('hears boulders land, and hit', () => {
    expect(heard(({ rollers }) => { rollers.thuds += 1 })).toEqual(['land'])
    expect(heard(({ rollers }) => { rollers.bumps += 1 })).toEqual(['land'])
  })

  it('hears each power', () => {
    for (const power of ['raise', 'push'] as const) {
      expect(heard(({ caster, rider, aim }) => caster.fire(power, 1, rider, aim))).toContain(power)
    }
    for (const power of ['carve', 'freeze'] as const) {
      expect(heard(({ caster, rider, aim }) => {
        aim.set(0, 0, 18)
        caster.paint(power, rider, aim)
      })).toContain(power)
    }
  })

  it('hears landings, falls, rescues and applause', () => {
    expect(heard(({ rider }) => { Object.assign(rider, { event: 'land', airTime: 0.9 }) })).toContain('land')
    expect(heard(({ rider }) => { rider.event = 'fall' })).toContain('fall')
    expect(heard(({ flock }) => { flock.following = 3 })).toContain('join')
    expect(heard(({ flock }) => { flock.cheers += 1 })).toContain('cheer')
  })

  it('chimes for a callout, and leaves the penguins quiet over jumps', () => {
    expect(heard(({ callouts }) => { callouts.count += 1 })).toContain('sparkle')
    expect(heard(({ rider, flock }) => {
      flock.following = 0
      rider.event = 'launch'
    })).toEqual([])
  })

  it('ignores tiny hops and a quiet world', () => {
    expect(heard(({ rider }) => { Object.assign(rider, { event: 'land', airTime: 0.05 }) })).toEqual([])
    expect(heard(() => {})).toEqual([])
  })

  it('is welcomed to the village once', () => {
    expect(heard(({ rider }) => { rider.position.z = 425 })).toContain('cheer')
  })
})
