import { COURSE } from '../course/courseProfile'

export type SoundName =
  | 'raise' | 'push' | 'carve' | 'freeze'
  | 'land' | 'fall' | 'join' | 'sparkle' | 'cheer' | 'eagle' | 'seal' | 'roar' | 'burp'

interface Sound {
  /** One is picked each time. */
  readonly files: readonly string[]
  readonly level: number
  /** Seconds before it may start again. */
  readonly gap: number
}

export const SOUNDS: Record<SoundName, Sound> = {
  raise: { files: ['raise'], level: 0.6, gap: 0.2 },
  push: { files: ['push'], level: 0.75, gap: 0.2 },
  carve: { files: ['carve'], level: 0.5, gap: 0.9 },
  freeze: { files: ['freeze'], level: 0.7, gap: 0.9 },
  land: { files: ['land'], level: 0.6, gap: 0.2 },
  fall: { files: ['fall'], level: 0.8, gap: 0.5 },
  // Soft, and one for each group that joins rather than one for each penguin.
  join: { files: ['baby1', 'baby2', 'baby3'], level: 0.35, gap: 1.2 },
  sparkle: { files: ['sparkle'], level: 0.3, gap: 0.5 },
  cheer: { files: ['cheer'], level: 0.4, gap: 1.5 },
  eagle: { files: ['eagle'], level: 0.12, gap: 5 },
  roar: { files: ['roar'], level: 0.45, gap: 1.5 },
  burp: { files: ['burp'], level: 0.4, gap: 1 },
  seal: { files: ['seal'], level: 0.25, gap: 3 },
}

export const MUSIC = {
  ride: { file: 'ride', level: 0.4 },
  village: { file: 'village', level: 0.4 },
} as const

export const MAX_VOICES = 12
const FADE_SECONDS = 3
const LOOP_BLEND_SECONDS = 3
/** Past the last chasm the village can be heard. */
const villageMusicFrom = () => Math.max(342, ...COURSE.chasms.map(([, far]) => far))
const FASTEST = 28

/**
 * Blends the end of a track into its beginning, so that jumping from the end
 * back to `LOOP_BLEND_SECONDS` carries straight on. Returns where to jump to.
 */
function blendLoop(buffer: AudioBuffer): number {
  const count = Math.floor(Math.min(LOOP_BLEND_SECONDS, buffer.duration / 3) * buffer.sampleRate)
  for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
    const samples = buffer.getChannelData(channel)
    const tail = buffer.length - count
    for (let i = 0; i < count; i += 1) {
      const angle = ((i + 1) / count) * (Math.PI / 2)
      samples[tail + i] = samples[tail + i] * Math.cos(angle) + samples[i] * Math.sin(angle)
    }
  }
  return count / buffer.sampleRate
}

interface Synth {
  readonly windGain: GainNode
  readonly windFilter: BiquadFilterNode
  readonly boardGain: GainNode
  readonly rumbleGain: GainNode
}

/** Plays every sound in the game. Silent until `unlock`, and if anything is missing. */
export class AudioDirector {
  private context: AudioContext | null = null
  private loading: Promise<void> | null = null
  private disposed = false
  private readonly buffers = new Map<string, AudioBuffer>()
  private readonly voices: AudioBufferSourceNode[] = []
  private readonly lastPlayed = new Map<SoundName, number>()
  private readonly loops: AudioBufferSourceNode[] = []
  private readonly musicGains = new Map<keyof typeof MUSIC, GainNode>()
  private synth: Synth | null = null
  private musicOn = true
  private inVillage = false
  private lastWind = -1
  private startedCount = 0

  public constructor(
    private readonly createContext: () => AudioContext,
    private readonly load: (file: string) => Promise<ArrayBuffer>,
  ) {}

  /** Browsers allow sound only after a key press or click: call this from one. */
  public unlock(): Promise<void> {
    if (this.disposed) return Promise.resolve()
    if (this.context) {
      this.resume()
      return this.loading ?? Promise.resolve()
    }
    try {
      this.context = this.createContext()
      this.resume()
      this.startSynth(this.context)
    } catch {
      return Promise.resolve()
    }
    this.loading = this.loadAll(this.context)
    return this.loading
  }

  private async loadAll(context: AudioContext): Promise<void> {
    const files = [
      ...Object.values(SOUNDS).flatMap((sound) => sound.files),
      ...Object.values(MUSIC).map(({ file }) => file),
    ]
    await Promise.all(files.map(async (file) => {
      try {
        const buffer = await context.decodeAudioData(await this.load(file))
        if (this.disposed) return
        this.buffers.set(file, buffer)
        for (const track of Object.keys(MUSIC) as (keyof typeof MUSIC)[]) {
          if (MUSIC[track].file === file) this.startMusic(context, track, buffer)
        }
      } catch {
        // The game plays the same without this sound.
      }
    }))
  }

  private startSynth(context: AudioContext): void {
    const noise = context.createBuffer(1, context.sampleRate * 2, context.sampleRate)
    const samples = noise.getChannelData(0)
    for (let i = 0; i < samples.length; i += 1) samples[i] = Math.random() * 2 - 1
    const source = context.createBufferSource()
    source.buffer = noise
    source.loop = true

    const windFilter = context.createBiquadFilter()
    windFilter.type = 'lowpass'
    windFilter.frequency.value = 300
    const windGain = context.createGain()
    windGain.gain.value = 0.03
    const boardFilter = context.createBiquadFilter()
    boardFilter.type = 'bandpass'
    boardFilter.frequency.value = 1800
    boardFilter.Q.value = 0.8
    const boardGain = context.createGain()
    boardGain.gain.value = 0

    source.connect(windFilter)
    windFilter.connect(windGain)
    windGain.connect(context.destination)
    source.connect(boardFilter)
    boardFilter.connect(boardGain)
    boardGain.connect(context.destination)
    // The avalanche, felt more than heard.
    const rumbleFilter = context.createBiquadFilter()
    rumbleFilter.type = 'lowpass'
    rumbleFilter.frequency.value = 130
    const rumbleGain = context.createGain()
    rumbleGain.gain.value = 0
    source.connect(rumbleFilter)
    rumbleFilter.connect(rumbleGain)
    rumbleGain.connect(context.destination)
    source.start()
    this.loops.push(source)
    this.synth = { windGain, windFilter, boardGain, rumbleGain }
  }

  private startMusic(context: AudioContext, track: keyof typeof MUSIC, buffer: AudioBuffer): void {
    const source = context.createBufferSource()
    const loopStart = blendLoop(buffer)
    source.buffer = buffer
    source.loop = true
    source.loopStart = loopStart
    source.loopEnd = buffer.duration
    const gain = context.createGain()
    gain.gain.value = this.musicLevels()[track]
    source.connect(gain)
    gain.connect(context.destination)
    source.start()
    this.loops.push(source)
    this.musicGains.set(track, gain)
  }

  /** The level each track is at, or fading to. */
  public musicLevels(): Record<keyof typeof MUSIC, number> {
    return {
      ride: this.musicOn && !this.inVillage ? MUSIC.ride.level : 0,
      village: this.musicOn && this.inVillage ? MUSIC.village.level : 0,
    }
  }

  private fadeMusic(seconds: number): void {
    if (!this.context) return
    const now = this.context.currentTime
    const levels = this.musicLevels()
    for (const [track, { gain }] of this.musicGains) {
      const from = gain.value
      gain.cancelScheduledValues(now)
      gain.setValueAtTime(from, now)
      gain.linearRampToValueAtTime(levels[track], now + seconds)
    }
  }

  public setMusic(on: boolean): void {
    if (on === this.musicOn) return
    this.musicOn = on
    this.fadeMusic(0.3)
  }

  public play(name: SoundName, volume = 1): void {
    const { context } = this
    if (!context || context.state !== 'running') return
    const { files, level, gap } = SOUNDS[name]
    const now = context.currentTime
    if (now - (this.lastPlayed.get(name) ?? -Infinity) < gap) return
    const buffer = this.buffers.get(files[Math.floor(Math.random() * files.length)])
    if (!buffer) return
    this.lastPlayed.set(name, now)
    if (this.voices.length >= MAX_VOICES) this.voices.shift()?.stop()

    const source = context.createBufferSource()
    source.buffer = buffer
    // Never quite the same twice.
    source.playbackRate.value = 0.94 + Math.random() * 0.12
    const gain = context.createGain()
    gain.gain.value = level * volume
    source.connect(gain)
    gain.connect(context.destination)
    source.onended = () => {
      const index = this.voices.indexOf(source)
      if (index >= 0) this.voices.splice(index, 1)
      gain.disconnect()
    }
    source.start()
    this.voices.push(source)
    this.startedCount += 1
  }

  /** Call every frame with the distance down the run, speed, how hard the board cuts, and how near an avalanche is. */
  public update(z: number, speed: number, carving: number, danger = 0): void {
    if (z > villageMusicFrom() !== this.inVillage) {
      this.inVillage = !this.inVillage
      this.fadeMusic(FADE_SECONDS)
    }
    if (!this.context || !this.synth) return
    // Frames are being drawn, so the player is back, perhaps from a sleeping headset.
    this.resume()
    const now = this.context.currentTime
    if (now - this.lastWind < 0.1) return
    this.lastWind = now
    const pace = Math.min(1, speed / FASTEST)
    this.synth.windFilter.frequency.setTargetAtTime(250 + pace * 1200, now, 0.1)
    this.synth.windGain.gain.setTargetAtTime(0.03 + pace * 0.2, now, 0.1)
    this.synth.rumbleGain.gain.setTargetAtTime(danger * 1.1, now, 0.2)
    this.synth.boardGain.gain.setTargetAtTime(
      speed > 1 ? Math.min(1, carving) * (0.04 + pace * 0.18) : 0, now, 0.05,
    )
  }

  public resume(): void {
    if (this.context?.state === 'suspended') this.context.resume().catch(() => {})
  }

  public pause(): void {
    if (this.context?.state === 'running') this.context.suspend().catch(() => {})
  }

  public report() {
    return {
      state: this.context?.state ?? 'locked',
      ready: this.buffers.size,
      started: this.startedCount,
      music: this.musicLevels(),
    }
  }

  public dispose(): void {
    this.disposed = true
    for (const source of [...this.voices, ...this.loops]) source.stop()
    this.voices.length = 0
    this.loops.length = 0
    this.musicGains.clear()
    this.context?.close().catch(() => {})
    this.context = null
  }
}
