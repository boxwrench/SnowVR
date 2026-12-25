import type * as THREE from 'three'

const GRAVITY = -9.8
/** Powder is light: it loses most of its speed within half a second. */
const DRAG = 1.9
const MIN_LIFE = 0.7
const LIFE_RANGE = 0.8
const FULL_SPEED = 28
const FULL_BANK = 0.4

/** Particles per second thrown by the board. */
export function getSprayRate(speed: number, bank: number): number {
  const pace = Math.min(1, Math.max(0, speed) / FULL_SPEED)
  const turn = Math.min(1, Math.abs(bank) / FULL_BANK)
  return pace * (140 + turn * 1100)
}

/** Fixed set of powder particles. Allocates only when constructed. */
export class SprayPool {
  public readonly positions: Float32Array
  /** Remaining life as a fraction of its span: 1 when thrown, 0 when gone. */
  public readonly life: Float32Array
  private readonly velocities: Float32Array
  private readonly spans: Float32Array
  private next = 0

  public constructor(
    private readonly capacity = 900,
    private readonly random: () => number = Math.random,
  ) {
    this.positions = new Float32Array(capacity * 3)
    this.velocities = new Float32Array(capacity * 3)
    this.life = new Float32Array(capacity)
    this.spans = new Float32Array(capacity).fill(1)
  }

  /** Throws `count` particles, replacing the oldest when none are free. */
  public emit(count: number, origin: THREE.Vector3, velocity: THREE.Vector3, spread: number): void {
    const jitter = () => (this.random() - 0.5) * 2 * spread
    for (let emitted = 0; emitted < Math.min(count, this.capacity); emitted += 1) {
      const i = this.next
      this.next = (this.next + 1) % this.capacity
      this.positions[i * 3] = origin.x + jitter() * 0.25
      this.positions[i * 3 + 1] = origin.y + Math.abs(jitter()) * 0.1
      this.positions[i * 3 + 2] = origin.z + jitter() * 0.25
      // One shared strength per particle feathers the plume into a fan.
      const strength = 1 - this.random() * 0.6 * Math.min(1, spread)
      this.velocities[i * 3] = velocity.x * strength + jitter()
      this.velocities[i * 3 + 1] = velocity.y * strength + jitter() * 0.6
      this.velocities[i * 3 + 2] = velocity.z * strength + jitter()
      this.life[i] = 1
      this.spans[i] = MIN_LIFE + this.random() * LIFE_RANGE
    }
  }

  /** Exact motion under gravity and drag, so frame rate cannot change it. */
  public step(dt: number, groundHeight: (x: number, z: number) => number): void {
    if (dt <= 0) return
    const decay = Math.exp(-DRAG * dt)
    const travel = (1 - decay) / DRAG
    const terminal = GRAVITY / DRAG
    for (let i = 0; i < this.capacity; i += 1) {
      if (this.life[i] <= 0) continue
      const x = i * 3
      const y = x + 1
      const z = x + 2
      this.positions[x] += this.velocities[x] * travel
      this.positions[y] += terminal * dt + (this.velocities[y] - terminal) * travel
      this.positions[z] += this.velocities[z] * travel
      this.velocities[x] *= decay
      this.velocities[y] = terminal + (this.velocities[y] - terminal) * decay
      this.velocities[z] *= decay
      this.life[i] = Math.max(0, this.life[i] - dt / this.spans[i])
      if (this.positions[y] <= groundHeight(this.positions[x], this.positions[z])) this.life[i] = 0
    }
  }

  public clear(): void {
    this.life.fill(0)
  }
}
