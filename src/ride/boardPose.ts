import * as THREE from 'three'

/** Metres from the middle of the board to either end. */
export const BOARD_HALF = 1.25
const HALF_WIDTH = 0.28
/** An end hanging this far below the line of the board is over a lip, not on snow. */
const OVERHANG = 0.45
const HIGHEST_LIFT = 0.7
/** Tangent by which the nose rides up in the deepest powder. */
const POWDER_NOSE = 0.16

export interface BoardPose {
  /** Up from the deck. */
  readonly normal: THREE.Vector3
  /** Metres the board is raised so that neither end cuts into the snow. */
  lift: number
}

export function createBoardPose(): BoardPose {
  return { normal: new THREE.Vector3(0, 1, 0), lift: 0 }
}

const wanted = new THREE.Vector3()

/** Where an end rests: on the snow, or carrying on straight when it hangs over a drop. */
function rest(snow: number, middle: number, otherEnd: number): number {
  const straight = 2 * middle - otherEnd
  return snow < Math.min(middle, straight) - OVERHANG ? straight : snow
}

/**
 * Lays the board across the snow under its nose and tail, as a stiff board
 * lies, rather than along the slope at its middle, which buries the nose at
 * the foot of every rise. Drawing only: the ride does not depend on it.
 */
export function stepBoardPose(
  pose: BoardPose,
  heightAt: (x: number, z: number) => number,
  x: number,
  y: number,
  z: number,
  heading: number,
  grounded: boolean,
  powder: number,
  dt: number,
): void {
  const { normal } = pose
  if (!grounded) {
    // Eases level in the air, ready for the landing.
    normal.lerp(wanted.set(0, 1, 0), 1 - Math.exp(-3 * dt)).normalize()
    pose.lift *= Math.exp(-10 * dt)
    return
  }
  const sin = Math.sin(heading)
  const cos = Math.cos(heading)
  const nose = heightAt(x + sin * BOARD_HALF, z + cos * BOARD_HALF)
  const tail = heightAt(x - sin * BOARD_HALF, z - cos * BOARD_HALF)
  const along = (rest(nose, y, tail) - rest(tail, y, nose)) / (2 * BOARD_HALF) + powder * POWDER_NOSE
  const across = (heightAt(x + cos * HALF_WIDTH, z - sin * HALF_WIDTH)
    - heightAt(x - cos * HALF_WIDTH, z + sin * HALF_WIDTH)) / (2 * HALF_WIDTH)
  wanted.set(-(sin * along + cos * across), 1, -(cos * along - sin * across)).normalize()
  normal.lerp(wanted, 1 - Math.exp(-18 * dt)).normalize()

  // Whatever the smoothing left behind is made up by raising the board.
  const slope = -(normal.x * sin + normal.z * cos) / normal.y
  const reach = BOARD_HALF * normal.y
  pose.lift = Math.max(0, Math.min(HIGHEST_LIFT, Math.max(
    nose - (y + slope * reach),
    tail - (y - slope * reach),
  )))
}
