import { COURSE, gullyCentre } from '../course/courseProfile'
import type { RiderState } from '../ride/riderMotion'
import type { Quests } from './quests'

/** Which way the hidden tape is, for a character who can tell. */
export interface TapePointer {
  /** Radians, like a rider's heading: 0 is downhill. */
  yaw: number
  /** 0 when there is nothing to show, 1 when there is. */
  size: number
  /** 0 when the tape is far off, 1 right beside it. */
  near: number
}

const TURN = 7
const GROW = 8
/** Metres at which it starts to get excited. */
const CLOSE = 30

export function createPointer(): TapePointer {
  return { yaw: 0, size: 0, near: 0 }
}

/** Call once per frame, after the rider has moved. `active` is false for whoever cannot find tapes, and behind a menu. */
export function stepPointer(pointer: TapePointer, rider: RiderState, quests: Quests, active: boolean, dt: number): void {
  const wanted = active && !quests.earned.has('tape') && rider.fallen === 0
  if (wanted) {
    const { x, z } = COURSE.tape
    const dx = gullyCentre(z) + x - rider.position.x
    const dz = z - rider.position.z
    const off = Math.atan2(dx, dz) - pointer.yaw
    // The short way round, and gently, so it never spins in anyone's face.
    pointer.yaw += Math.atan2(Math.sin(off), Math.cos(off)) * (pointer.size === 0 ? 1 : 1 - Math.exp(-TURN * dt))
    pointer.near = Math.max(0, 1 - Math.hypot(dx, dz) / CLOSE)
  }
  pointer.size += ((wanted ? 1 : 0) - pointer.size) * (1 - Math.exp(-GROW * dt))
  if (!wanted && pointer.size < 0.002) pointer.size = 0
}
