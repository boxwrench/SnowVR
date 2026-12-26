import * as THREE from 'three'
import { chasmDepth } from '../course/courseProfile'
import { MOUNTAIN } from '../course/courses'
import {
  applySlopeGravity,
  getIceBoostFactor,
  getSurfaceFriction,
  getSurfaceMaxSpeed,
  TERRAIN_GRAVITY,
} from '../xr/surfacePhysics'

/** Whatever the board can ride. `y` lets a bridge and the ground below it coexist. */
export interface Ground {
  getHeight(x: number, z: number, y: number): number
  /** The mountain as it was before anyone moved the snow. Absent where nothing moves. */
  getUntouchedHeight?(x: number, z: number): number
  getNormal(x: number, z: number, target: THREE.Vector3, y: number): THREE.Vector3
  getIce(x: number, z: number, y: number): number
  getWetness(x: number, z: number): number
  getPowder(x: number, z: number): number
  /** Bare glacier ice, and grooves carved in it, 0 to 1. Absent where there is none. */
  getSlick?(x: number, z: number): number
  getGroove?(x: number, z: number): number
}

export interface RiderInput {
  turn: number
  forward: number
  boost: boolean
  /** Extra friction, used to coast to rest at the end of the run. */
  brake?: number
  /** Help from the penguins brought along, 0 to 1: a faster board and higher jumps. */
  love?: number
  /** True for the one step in which the player asks to jump. */
  jump?: boolean
  /** How well this character jumps; 1 is as usual. */
  spring?: number
  /** How fast this character rides; 1 is as usual. */
  pace?: number
  /** How fast this character is on ice; 1 is as usual. */
  glide?: number
}

export interface RiderState {
  /** Where the board touches, or would touch, the snow. */
  position: THREE.Vector3
  velocity: THREE.Vector3
  heading: number
  bank: number
  grounded: boolean
  /** Seconds since take-off; keeps its value after landing. */
  airTime: number
  /** Safe place to return to after a fall. */
  checkpoint: THREE.Vector3
  /** What happened during the latest step. */
  event: 'none' | 'launch' | 'land' | 'fall' | 'respawn'
  /** 1 for a landing that followed the slope, 0 for one that slapped flat. */
  landingQuality: number
  /** Seconds for which a jump asked for in the air still counts. */
  jumpWanted: number
  /** Seconds left before a fallen rider reappears; 0 when riding. */
  fallen: number
}

const SUBSTEP = 1 / 120
const MAX_FRAME = 0.05
const TURN_RATE = 3
/** How much of the usual slowing a board feels when the stick asks for less speed than it has. */
const ROLL_OUT = 0.35
/** Faster than this, which takes ice, snow slows the board in full. */
const SNOW_PACE = 21
/** Share of a skid that a carved turn gives back as speed. */
const CARVE_RETURN = 0.7
/** Nobody rides faster, on any surface or with any help: much more, and a jump would carry over a chasm. */
const FASTEST = 46.75
/** Slower than this on a gentle slope, a board left alone stays put. */
const STANDING = 0.5
const LEVEL_ENOUGH = 0.97
/** Below this speed a braking board digs in, harder than any slope can pull, and stops for good. */
const DIG_IN_SPEED = 3
const DIG_IN = 9
const AIR_TURN = 0.35
const FULL_BANK = 0.4
const SIDE_LIMIT = 56
/** The snow ends a little beyond these, on every course. */
const TOP_LIMIT = MOUNTAIN.startZ + 8
const BOTTOM_LIMIT = MOUNTAIN.endZ - 8
/** Snow displaced by less than this counts as untouched. */
const MOVED = 0.15
/** Room to turn round in between a checkpoint and the brink. */
const BRINK = 6
/** Metres looked ahead for faces too steep to climb, and the tangent that counts. */
const WALL_PROBE = 0.6
const WALL_ANGLE = (46 * Math.PI) / 180
const WALL_SLOPE = Math.tan(WALL_ANGLE)
const WALL_NORMAL_Y = Math.cos(WALL_ANGLE)
/** At this pace a rider may climb out of what they dug, over banks up to this high. */
const CLIMB_SPEED = 3
const CLIMB_BANK = 1.7
/** The board leaves the snow only if it would clear it by this much this soon. */
const LAUNCH_LOOKAHEAD = 0.12
const LAUNCH_CLEARANCE = 0.2
const MAX_LIFT = 9
/** Shares of extra speed, and of extra lift at take-off, with every penguin along. */
const LOVE_SPEED = 0.25
const LOVE_LIFT = 0.12
/** Upward speed of a jump, and the most it can reach together with a ramp. */
const JUMP_LIFT = 5.4
/** Metres a jump may carry on the flat. The faster the board, the lower the jump, so no gap is cleared without a power. */
const JUMP_LENGTH = 13
const MAX_JUMP = 11
const JUMP_MEMORY = 0.15
/** Deep powder is slower than packed snow, never a trap. */
const POWDER_SPEED = 8
const POWDER_BOOST_SPEED = 10.5
const POWDER_DRAG = 1.2
/** Bare ice barely holds an edge or a push, so the board goes wide in a bend. */
const SLICK_GRIP = 0.35
const SLICK_DRAG = 0.9
const SLICK_PUSH = 0.42
/** A carved groove holds the board hard, speeds it up, and lets it go this fast. */
const GROOVE_GRIP = 7
const GROOVE_DRAG = 1.3
const GROOVE_PULL = 8
const GROOVE_SPEED = 25
const FALL_DEPTH = 6
const FALL_SECONDS = 0.9
/** Hitting ground this far above the board is hitting a wall, not landing. */
const LEDGE = 0.7

const normal = new THREE.Vector3()
const direction = new THREE.Vector3()
const sideways = new THREE.Vector3()
const wallNormal = new THREE.Vector3()

export function createRider(): RiderState {
  return {
    position: new THREE.Vector3(),
    velocity: new THREE.Vector3(),
    heading: 0,
    bank: 0,
    grounded: true,
    airTime: 0,
    checkpoint: new THREE.Vector3(),
    event: 'none',
    landingQuality: 1,
    jumpWanted: 0,
    fallen: 0,
  }
}

/** Puts the rider at rest on the ground, facing downhill. */
export function placeRider(state: RiderState, ground: Ground, x: number, z: number): void {
  state.position.set(x, 0, z)
  state.position.y = ground.getHeight(x, z, Infinity)
  state.velocity.set(0, 0, 0)
  state.heading = 0
  state.bank = 0
  state.grounded = true
  state.airTime = 0
  state.jumpWanted = 0
  state.fallen = 0
  state.checkpoint.copy(state.position)
}

function isWallAhead(state: RiderState, ground: Ground, dx: number, dz: number): boolean {
  const { x, y, z } = state.position
  const rise = ground.getHeight(x + dx * WALL_PROBE, z + dz * WALL_PROBE, y) - y
  if (rise > WALL_PROBE * WALL_SLOPE) return true
  // Any more, and riding along a face would gain height on every pass.
  if (rise < 0.02) return false
  // Traversing must not become a way up a face too steep to climb head on.
  ground.getNormal(x + dx * WALL_PROBE, z + dz * WALL_PROBE, wallNormal, y)
  return wallNormal.y < WALL_NORMAL_Y && dx * wallNormal.x + dz * wallNormal.z < -0.02
}

/**
 * Whether the wall ahead exists only because the player dug or piled snow.
 * Without this, a bend carved carelessly could hold them for good.
 */
function isOwnDigging(state: RiderState, ground: Ground, dx: number, dz: number): boolean {
  if (!ground.getUntouchedHeight) return false
  const { x, y, z } = state.position
  const px = x + dx * WALL_PROBE
  const pz = z + dz * WALL_PROBE
  const here = ground.getUntouchedHeight(x, z)
  const there = ground.getUntouchedHeight(px, pz)
  // On untouched snow a steep face is the mountain's, whatever the angle of approach.
  const moved = Math.max(Math.abs(y - here), Math.abs(ground.getHeight(px, pz, y) - there))
  if (moved < MOVED) return false
  return there - here < WALL_PROBE * WALL_SLOPE && ground.getHeight(px, pz, y) < there + CLIMB_BANK
}

/** Turns velocity along any wall in the way, or stops it in a corner. */
function deflect(state: RiderState, ground: Ground): void {
  const { velocity, position } = state
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const speed = Math.hypot(velocity.x, velocity.z)
    if (speed < 1e-4) return
    const dx = velocity.x / speed
    const dz = velocity.z / speed
    if (!isWallAhead(state, ground, dx, dz)) return
    if (speed <= CLIMB_SPEED * 1.1 && isOwnDigging(state, ground, dx, dz)) {
      // Step by step up the bank, never fast enough to use it as a ramp.
      const pace = Math.min(1, CLIMB_SPEED / speed)
      velocity.x *= pace
      velocity.z *= pace
      return
    }
    ground.getNormal(position.x + dx * WALL_PROBE, position.z + dz * WALL_PROBE, wallNormal, position.y)
    wallNormal.y = 0
    if (wallNormal.length() < 0.3) wallNormal.set(-dx, 0, -dz)
    wallNormal.normalize()
    const into = velocity.x * wallNormal.x + velocity.z * wallNormal.z
    if (into >= 0 || attempt === 1) {
      velocity.x = 0
      velocity.z = 0
      return
    }
    velocity.x -= wallNormal.x * into
    velocity.z -= wallNormal.z * into
  }
}

function drive(state: RiderState, input: RiderInput, ground: Ground, h: number): void {
  const { position, velocity } = state
  ground.getNormal(position.x, position.z, normal, position.y)
  const iceAmount = ground.getIce(position.x, position.z, position.y)
  const ice = getIceBoostFactor(iceAmount)
  const powder = ground.getPowder(position.x, position.z)
    * (1 - THREE.MathUtils.smoothstep(iceAmount, 0.15, 0.5))
  const slick = (ground.getSlick?.(position.x, position.z) ?? 0) * (1 - ice)
  const groove = ground.getGroove?.(position.x, position.z) ?? 0
  let friction = getSurfaceFriction(ice, ground.getWetness(position.x, position.z)) + powder * POWDER_DRAG
  let grip = friction
  if (slick > 0 || groove > 0) {
    friction = THREE.MathUtils.lerp(THREE.MathUtils.lerp(friction, SLICK_DRAG, slick), GROOVE_DRAG, groove)
    grip = THREE.MathUtils.lerp(THREE.MathUtils.lerp(grip, SLICK_GRIP, slick), GROOVE_GRIP, groove)
  }
  const brake = input.brake ?? 0
  const eager = (input.pace ?? 1) * (1 + ((input.glide ?? 1) - 1) * Math.max(ice, slick, groove)) * (1 + (input.love ?? 0) * LOVE_SPEED)
  const topSpeed = Math.min(FASTEST, eager * THREE.MathUtils.lerp(
    Math.max(getSurfaceMaxSpeed(input.boost, ice), GROOVE_SPEED * groove),
    input.boost ? POWDER_BOOST_SPEED : POWDER_SPEED,
    powder,
  ))

  state.heading += input.turn * TURN_RATE * h
  velocity.y = 0
  const before = velocity.length()
  if (input.forward === 0 && before < STANDING && normal.y > LEVEL_ENOUGH) {
    // The edges hold a board that is not going anywhere.
    velocity.set(0, 0, 0)
    return
  }
  direction.set(Math.sin(state.heading), 0, Math.cos(state.heading))
  const along = velocity.dot(direction)
  const push = input.forward * (input.boost ? 40 : 25) * eager * (1 - slick * (1 - SLICK_PUSH))
  let pull = push - (friction + brake) * along
  if (input.forward > 0) pull += groove * GROOVE_PULL
  if (input.forward >= 0 && along > 0) {
    // The stick sets the pace, but easing off rolls out instead of stopping dead.
    pull += Math.max(0, friction * Math.min(along, SNOW_PACE) - push) * (1 - ROLL_OUT)
  }

  sideways.copy(velocity).addScaledVector(direction, -along)
  const skid = sideways.length()
  sideways.multiplyScalar(Math.exp(-(grip + brake) * h))
  // Carving turns part of the sideways slide into speed along the board.
  const speed = Math.abs(along)
  const carved = before > 0.01 ? (skid - sideways.length()) * (speed / before) * CARVE_RETURN : 0
  velocity.copy(direction)
    .multiplyScalar(along + Math.sign(along) * carved + pull * h)
    .add(sideways)
  if (ice > 0) {
    // Ice pulls along the way the board already slides, not the way it points.
    if (before > 0.3) direction.copy(velocity).normalize()
    velocity.addScaledVector(direction, 18 * ice * h)
  }
  applySlopeGravity(velocity, normal, h)
  velocity.y = 0
  const after = velocity.length()
  if (brake > 0 && input.forward === 0 && after < DIG_IN_SPEED) {
    velocity.multiplyScalar(after > DIG_IN * h ? 1 - (DIG_IN * h) / after : 0)
  }
  // Leaving a fast surface bleeds speed off rather than cutting it.
  const limit = Math.max(topSpeed, before * Math.exp(-3 * h))
  if (velocity.length() > limit) velocity.setLength(limit)
}

function stepGrounded(state: RiderState, input: RiderInput, ground: Ground, h: number): void {
  const { position, velocity } = state
  drive(state, input, ground, h)
  deflect(state, ground)

  const speed = Math.hypot(velocity.x, velocity.z)
  let lift = 0
  if (speed > 0.01) {
    // Measured behind the board, so the drop beyond a lip cannot flatten it.
    const back = 0.5 / speed
    const behind = ground.getHeight(
      position.x - velocity.x * back,
      position.z - velocity.z * back,
      position.y,
    )
    lift = THREE.MathUtils.clamp(((position.y - behind) / 0.5) * speed, -30, MAX_LIFT)
  }

  // A landing gets a frame to itself, so whatever was landed still counts.
  // Nor off a steep face, where jump after jump would climb it.
  const steep = ground.getNormal(position.x, position.z, normal, position.y).y < WALL_NORMAL_Y
  if (state.jumpWanted > 0 && state.event !== 'land' && !steep) {
    state.jumpWanted = 0
    state.grounded = false
    state.airTime = 0
    state.event = 'launch'
    const pace = Math.max(0.01, Math.hypot(velocity.x, velocity.z))
    const jump = Math.min(JUMP_LIFT * (input.spring ?? 1), (TERRAIN_GRAVITY * JUMP_LENGTH) / (2 * pace))
    velocity.y = Math.min(MAX_JUMP, Math.max(0, lift) * (1 + (input.love ?? 0) * LOVE_LIFT) + jump)
    return
  }

  const x = THREE.MathUtils.clamp(position.x + velocity.x * h, -SIDE_LIMIT, SIDE_LIMIT)
  const z = THREE.MathUtils.clamp(position.z + velocity.z * h, TOP_LIMIT, BOTTOM_LIMIT)
  const under = ground.getHeight(x, z, position.y)
  const flightY = position.y + lift * h - 0.5 * TERRAIN_GRAVITY * h * h
  if (under < flightY) {
    const t = LAUNCH_LOOKAHEAD
    const aheadY = position.y + lift * t - 0.5 * TERRAIN_GRAVITY * t * t
    const ahead = ground.getHeight(position.x + velocity.x * t, position.z + velocity.z * t, aheadY)
    if (aheadY - ahead > LAUNCH_CLEARANCE) {
      state.grounded = false
      state.airTime = 0
      state.event = 'launch'
      velocity.y = lift > 0 ? lift * (1 + (input.love ?? 0) * LOVE_LIFT) : lift
      return
    }
  }
  position.set(x, under, z)
  velocity.y = lift
}

function stepAirborne(state: RiderState, input: RiderInput, ground: Ground, h: number): void {
  const { position, velocity } = state
  state.airTime += h
  const turn = input.turn * TURN_RATE * AIR_TURN * h
  state.heading += turn
  const cos = Math.cos(turn)
  const sin = Math.sin(turn)
  velocity.set(velocity.x * cos + velocity.z * sin, velocity.y, velocity.z * cos - velocity.x * sin)

  const x = THREE.MathUtils.clamp(position.x + velocity.x * h, -SIDE_LIMIT, SIDE_LIMIT)
  const z = THREE.MathUtils.clamp(position.z + velocity.z * h, TOP_LIMIT, BOTTOM_LIMIT)
  const y = position.y + velocity.y * h - 0.5 * TERRAIN_GRAVITY * h * h
  velocity.y -= TERRAIN_GRAVITY * h
  // Asked from the height before the step, so a fast fall cannot skip a bridge.
  const under = ground.getHeight(x, z, position.y)

  if (under - Math.min(y, position.y) > LEDGE && under > position.y) {
    // A wall in mid-air: keep falling, but no further forward.
    deflect(state, ground)
    if (isWallAhead(state, ground, 0, 1)) velocity.z = Math.min(0, velocity.z)
    position.y = Math.max(y, ground.getHeight(position.x, position.z, position.y))
    return
  }
  position.set(x, Math.max(y, under), z)
  if (y > under) return

  ground.getNormal(x, z, normal, position.y)
  const speed = velocity.length()
  const into = Math.max(0, -velocity.dot(normal))
  state.landingQuality = speed < 0.01
    ? 1
    : 1 - THREE.MathUtils.clamp((into / speed - 0.12) / 0.5, 0, 1)
  velocity.addScaledVector(normal, into)
  velocity.multiplyScalar(THREE.MathUtils.lerp(0.82, 1, Math.min(1, state.landingQuality / 0.8)))
  state.grounded = true
  state.event = 'land'
}

/** Held on a face too steep to climb, as after a jump that comes up just short. */
function isClinging({ position, velocity, grounded }: RiderState, ground: Ground): boolean {
  if (!grounded || Math.hypot(velocity.x, velocity.z) > CLIMB_SPEED) return false
  return ground.getNormal(position.x, position.z, normal, position.y).y < WALL_NORMAL_Y
}

/** Advances the rider in place. Results do not depend on the frame rate. */
export function stepRider(state: RiderState, input: RiderInput, ground: Ground, dt: number): void {
  state.event = 'none'
  const frame = THREE.MathUtils.clamp(dt, 0, MAX_FRAME)
  if (frame === 0) return

  if (state.fallen > 0) {
    state.fallen = Math.max(0, state.fallen - frame)
    if (state.fallen === 0) {
      placeRider(state, ground, state.checkpoint.x, state.checkpoint.z)
      state.event = 'respawn'
    }
    return
  }

  state.bank += (-input.turn * FULL_BANK - state.bank) * (1 - Math.exp(-12 * frame))
  state.jumpWanted = input.jump ? JUMP_MEMORY : Math.max(0, state.jumpWanted - frame)
  const steps = Math.ceil(frame / SUBSTEP)
  for (let step = 0; step < steps; step += 1) {
    if (state.grounded) stepGrounded(state, input, ground, frame / steps)
    else stepAirborne(state, input, ground, frame / steps)
  }

  const { x, y, z } = state.position
  // Asked of the chasm itself, because its edges wander away from the riding line.
  const overChasm = chasmDepth(x, z) > 0
  if (overChasm && (y < state.checkpoint.y - FALL_DEPTH || isClinging(state, ground))) {
    state.velocity.set(0, 0, 0)
    state.fallen = FALL_SECONDS
    state.event = 'fall'
  } else if (state.grounded && !overChasm && chasmDepth(x, z + BRINK) === 0) {
    state.checkpoint.copy(state.position)
  }
}
