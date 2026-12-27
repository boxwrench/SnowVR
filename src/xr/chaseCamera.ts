/**
 * WebXR's local forward vector is -Z, while the rider's heading zero advances
 * along +Z. Rotate the player origin half a turn to keep the rider in front.
 */
export function getXrChaseYaw(heading: number): number {
  return heading + Math.PI
}

/** The way a headset's view faces. It follows the rider, but on its own gentle terms. */
export interface View {
  yaw: number
  /** Radians per second. */
  rate: number
  /** How white the view is, 0 to 1, to hide a jump. */
  veil: number
  /** On the way to white. */
  closing: boolean
  sinceJump: number
  /** The rider's heading a frame ago, and for how long it has hardly changed. */
  heading: number
  held: number
}

export function createView(): View {
  return { yaw: 0, rate: 0, veil: 0, closing: false, sinceJump: Infinity, heading: 0, held: 0 }
}

/** Radians per second. Faster turning of the whole view is what makes people queasy. */
const FASTEST_TURN = 1.3
/** Turning speed for each radian the rider has turned out of the quiet zone. */
const EAGERNESS = 3
/** The rider can weave this far to either side without turning the view. */
const QUIET = 0.09
/** Within the quiet zone the view drifts round too slowly to notice. */
const DRIFT = 0.05
/** How quickly a turn starts and stops. */
const SMOOTHNESS = 6
/** Radians per second gained or lost per second, even when the rider spins right round. */
const SHARPEST = 5

/** Turns the view toward the rider's heading: slowly, smoothly, and not for every wiggle. */
export function stepView(view: View, heading: number, dt: number): void {
  const off = Math.atan2(Math.sin(heading - view.yaw), Math.cos(heading - view.yaw))
  const beyond = Math.sign(off) * Math.max(0, Math.abs(off) - QUIET)
  const drift = Math.max(-DRIFT, Math.min(DRIFT, off))
  const wanted = Math.max(-FASTEST_TURN, Math.min(FASTEST_TURN, beyond * EAGERNESS + drift))
  const change = (wanted - view.rate) * (1 - Math.exp(-SMOOTHNESS * dt))
  view.rate += Math.max(-SHARPEST * dt, Math.min(SHARPEST * dt, change))
  view.yaw += view.rate * dt
}

const BLINK_CLOSE = 0.25
const BLINK_OPEN = 0.35

/** Whiteness that hides the moment a fallen rider, and the view, are put back. */
export function stepBlink(opacity: number, fallen: number, dt: number): number {
  if (fallen > 0) return Math.max(opacity, Math.min(1, 1 - (fallen - dt) / BLINK_CLOSE))
  return Math.max(0, opacity - dt / BLINK_OPEN)
}

const HIGHEST_RISE = 5
/** Sight is aimed at the rider's chest and kept this far above the snow. */
const CHEST = 1
const CLEARANCE = 0.4

/** Camera height needed to see the rider over whatever snow lies between them. */
export function clearSightHeight(
  rider: { readonly x: number; readonly y: number; readonly z: number },
  cameraX: number,
  cameraY: number,
  cameraZ: number,
  groundHeight: (x: number, z: number) => number,
): number {
  const chest = rider.y + CHEST
  let needed = cameraY
  for (let i = 2; i <= 8; i += 1) {
    const f = i / 8
    const ground = groundHeight(
      rider.x + (cameraX - rider.x) * f,
      rider.z + (cameraZ - rider.z) * f,
    ) + CLEARANCE
    needed = Math.max(needed, chest + (ground - chest) / f)
  }
  return Math.min(needed, cameraY + HIGHEST_RISE)
}
