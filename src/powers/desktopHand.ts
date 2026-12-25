import type { GestureSample } from './castGesture'

/** Pixels of upward drag that make a full-strength cast. */
const FULL_DRAG = 180
const FULL_SWEEP = 0.35
/** Metres per frame; under the jump that means lost tracking. */
const FASTEST = 0.3

/** Turns a mouse drag or a held key into the hand movement a gesture expects. */
export class DesktopHand {
  private down = false
  private unseen = false
  private lost = false
  private startY: number | null = null
  private target = 0
  private reach = 0

  /** `y` is the pointer's height in pixels; leave it out for a key. */
  public press(y?: number): void {
    if (this.down) return
    this.down = true
    // Remembered until a frame sees it, however quickly it is let go.
    this.unseen = true
    this.lost = false
    this.startY = y ?? null
    this.target = 0
    this.reach = 0
  }

  public drag(y: number): void {
    if (this.down && this.startY !== null) this.target = ((this.startY - y) / FULL_DRAG) * FULL_SWEEP
  }

  public release(): void {
    this.down = false
  }

  public cancel(): void {
    this.down = false
    this.unseen = false
    this.lost = true
  }

  /** Call once per frame. */
  public sample(kind: 'raise' | 'push', out: GestureSample): GestureSample {
    // The first frame reports the starting point, or the sweep would lose its beginning.
    if (!this.unseen) {
      this.reach += Math.max(-FASTEST, Math.min(FASTEST, this.target - this.reach))
    }
    out.held = this.down || this.unseen
    out.tracked = !this.lost
    out.x = 0
    out.y = kind === 'raise' ? this.reach : 0
    out.z = kind === 'push' ? -this.reach : 0
    this.unseen = false
    this.lost = false
    return out
  }
}
