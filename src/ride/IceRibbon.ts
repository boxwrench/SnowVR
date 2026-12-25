export const RIBBON_LIFE = 12
/** Seconds before the end at which a piece starts to crack. */
export const RIBBON_WARNING = 2
export const RIBBON_PIECE = 2
export const RIBBON_WIDTH = 3.5
const OVERLAP = 0.25
/** A rider this far below the surface still steps up onto it. */
const STEP_UP = 1

export interface RibbonPiece {
  x: number
  y: number
  z: number
  heading: number
  /** Metres climbed per metre along the heading. */
  slope: number
  /** Seconds left; zero or less means gone. */
  life: number
}

/** Ice hanging over a gap, where there is no snow surface to freeze. */
export class IceRibbon {
  public readonly pieces: RibbonPiece[]
  private next = 0

  public constructor(capacity = 64) {
    this.pieces = Array.from({ length: capacity }, () => ({ x: 0, y: 0, z: 0, heading: 0, slope: 0, life: 0 }))
  }

  /** Adds a piece centred on a point, replacing the oldest if none are free. */
  public extend(x: number, y: number, z: number, heading: number, slope = 0): void {
    const piece = this.pieces[this.next]
    this.next = (this.next + 1) % this.pieces.length
    piece.x = x
    piece.y = y
    piece.z = z
    piece.heading = heading
    piece.slope = slope
    piece.life = RIBBON_LIFE
  }

  /** The highest piece here that someone at height `y` could stand on, if any. */
  public heightAt(x: number, z: number, y: number): number | null {
    let top: number | null = null
    for (const piece of this.pieces) {
      if (piece.life <= 0) continue
      const dx = x - piece.x
      const dz = z - piece.z
      if (Math.abs(dx) + Math.abs(dz) > RIBBON_PIECE + RIBBON_WIDTH) continue
      const sin = Math.sin(piece.heading)
      const cos = Math.cos(piece.heading)
      const along = dx * sin + dz * cos
      if (Math.abs(along) > RIBBON_PIECE / 2 + OVERLAP) continue
      if (Math.abs(dx * cos - dz * sin) > RIBBON_WIDTH / 2) continue
      const surface = piece.y + along * piece.slope
      if (surface > y + STEP_UP || (top !== null && surface <= top)) continue
      top = surface
    }
    return top
  }

  public step(dt: number): void {
    for (const piece of this.pieces) if (piece.life > 0) piece.life -= dt
  }

  public clear(): void {
    for (const piece of this.pieces) piece.life = 0
  }
}
