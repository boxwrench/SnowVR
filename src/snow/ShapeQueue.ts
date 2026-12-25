import { GROW_SECONDS, MAX_SHAPES, type SnowShape } from './snowShape'

export { GROW_SECONDS }

/**
 * Shapes that are still growing. Each stays active until it has been applied
 * once at full size, so the result never depends on the frame rate.
 */
export class ShapeQueue {
  public readonly active: SnowShape[] = []
  private readonly waiting: SnowShape[] = []

  public get busy(): boolean {
    return this.active.length > 0 || this.waiting.length > 0
  }

  /** Returns the queued copy, which may be enlarged while it is live. */
  public add(shape: SnowShape): SnowShape {
    const live = { ...shape, age: 0 }
    this.waiting.push(live)
    return live
  }

  /** Has an enlarged shape applied again, even one that had finished growing. */
  public refresh(live: SnowShape): void {
    // Just short of full size, so the next step applies it before letting it go.
    live.age = Math.min(live.age, GROW_SECONDS * 0.999)
    if (!this.active.includes(live) && !this.waiting.includes(live)) this.waiting.push(live)
  }

  /** Call once per frame, before applying `active` to the snow. */
  public step(dt: number): void {
    // Whatever was full size last frame has been applied and can go.
    for (let i = this.active.length - 1; i >= 0; i -= 1) {
      if (this.active[i].age >= GROW_SECONDS) this.active.splice(i, 1)
    }
    while (this.waiting.length > 0 && this.active.length < MAX_SHAPES) {
      this.active.push(this.waiting.shift()!)
    }
    for (const shape of this.active) shape.age = Math.min(GROW_SECONDS, shape.age + dt)
    // More casts than slots: finish the oldest now to make room.
    for (let i = 0; i < Math.min(this.waiting.length, this.active.length); i += 1) {
      this.active[i].age = GROW_SECONDS
    }
  }

  public clear(): void {
    this.active.length = 0
    this.waiting.length = 0
  }
}
