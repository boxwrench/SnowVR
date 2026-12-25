import type { RiderState } from '../ride/riderMotion'

/** Turns of the penguin and board in the air. They are for show: the ride is the same. */
export interface Tricks {
  /** Radians turned over backward, and round, so far in this jump. */
  flip: number
  spin: number
  flipGoal: number
  spinGoal: number
  flipHeld: boolean
  spinHeld: boolean
  /** Whole turns brought down safely; set only for the frame of the landing. */
  landedFlips: number
  landedSpins: number
}

const TURN = Math.PI * 2
const TURN_SECONDS = 0.62
/** A turn at least this complete is finished for the player on landing. */
const NEARLY = 0.6
const SETTLE = 16

export function createTricks(): Tricks {
  return {
    flip: 0, spin: 0, flipGoal: 0, spinGoal: 0,
    flipHeld: false, spinHeld: false, landedFlips: 0, landedSpins: 0,
  }
}

function advance(angle: number, goal: number, dt: number): number {
  return Math.min(goal, angle + (TURN / TURN_SECONDS) * dt)
}

/** Eases to an upright board by the shorter way, then forgets the turns made. */
function settle(angle: number, goal: number, dt: number): number {
  const next = goal + (angle - goal) * Math.exp(-SETTLE * dt)
  return Math.abs(next - goal) < 0.01 ? 0 : next
}

const wholeTurns = (angle: number) => Math.floor(angle / TURN + 1 - NEARLY + 1e-6)

/** Call once per frame, after the rider has moved. */
export function stepTricks(tricks: Tricks, rider: RiderState, flipButton: boolean, spinButton: boolean, dt: number): void {
  tricks.landedFlips = 0
  tricks.landedSpins = 0
  if (rider.fallen > 0 || rider.event === 'respawn') {
    tricks.flip = tricks.spin = tricks.flipGoal = tricks.spinGoal = 0
  } else if (rider.grounded) {
    if (rider.event === 'land') {
      tricks.landedFlips = wholeTurns(tricks.flip)
      tricks.landedSpins = wholeTurns(tricks.spin)
      tricks.flipGoal = tricks.landedFlips * TURN
      tricks.spinGoal = tricks.landedSpins * TURN
    }
    tricks.flip = settle(tricks.flip, tricks.flipGoal, dt)
    tricks.spin = settle(tricks.spin, tricks.spinGoal, dt)
    if (tricks.flip === 0) tricks.flipGoal = 0
    if (tricks.spin === 0) tricks.spinGoal = 0
  } else {
    // Only a press made in the air starts a trick; a boost held through the jump does not.
    const flipping = tricks.flip < tricks.flipGoal
    const spinning = tricks.spin < tricks.spinGoal
    if (flipButton && !flipping && (!tricks.flipHeld || tricks.flipGoal > 0)) tricks.flipGoal += TURN
    if (spinButton && !spinning && (!tricks.spinHeld || tricks.spinGoal > 0)) tricks.spinGoal += TURN
    tricks.flip = advance(tricks.flip, tricks.flipGoal, dt)
    tricks.spin = advance(tricks.spin, tricks.spinGoal, dt)
  }
  tricks.flipHeld = flipButton
  tricks.spinHeld = spinButton
}

export function isTricking(tricks: Tricks): boolean {
  return tricks.flip > 0 || tricks.spin > 0
}
