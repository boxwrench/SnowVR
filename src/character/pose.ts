import type { SignatureId } from './characters'

/** What the rider is doing, as far as their body is concerned. */
export interface Doing {
  /** Lean of the board into a turn, in radians. */
  readonly bankRoll: number
  readonly speed: number
  readonly airborne: boolean
  /** About to touch down: everything goes back where it belongs. */
  readonly bracing: boolean
  readonly casting: boolean
  /** Whole turns asked for in this jump. */
  readonly flips: number
  readonly spins: number
  /** Tricks landed since the page opened; a new one is celebrated. */
  readonly landed: number
}

/**
 * Everything that can bend. Angles in radians. Distances are in metres for the
 * board and in body heights for the hips. `Front` is towards the nose of the board.
 */
export interface Pose {
  /** Share of the legs' length the body sinks. */
  crouch: number
  hipX: number; hipY: number; hipZ: number
  /** The whole body: forward, towards the nose, and round. */
  tipX: number; tipY: number; tipZ: number
  lean: number; side: number; twist: number
  nod: number; look: number; tilt: number
  /** Raised out to the side, and swung forward. */
  outFront: number; swingFront: number
  outBack: number; swingBack: number
  /** 1 holds the board there. */
  holdFront: number; holdBack: number
  tailSide: number; tailUp: number
  boardX: number; boardY: number; boardZ: number
  boardTipX: number; boardTipY: number; boardTipZ: number
  /** 1 while the feet are strapped in. */
  strapped: number
}

const REST: Pose = {
  crouch: 0, hipX: 0, hipY: 0, hipZ: 0, tipX: 0, tipY: 0, tipZ: 0, lean: 0, side: 0, twist: 0, nod: 0, look: 0, tilt: 0,
  outFront: 0, swingFront: 0, outBack: 0, swingBack: 0, holdFront: 0, holdBack: 0, tailSide: 0, tailUp: 0,
  boardX: 0, boardY: 0, boardZ: 0, boardTipX: 0, boardTipY: 0, boardTipZ: 0, strapped: 1,
}
const PARTS = Object.keys(REST) as (keyof Pose)[]
/** These must be exactly right on landing, so they never overshoot. */
const EXACT = new Set<keyof Pose>(PARTS.filter((part) => /^(board|hold|strapped|tip|hip)/.test(part)))

export type Whirl = 'x' | 'y' | 'z' | null

export interface Poser {
  readonly pose: Pose
  readonly speeds: Pose
  readonly wanted: Pose
  /** On the board, in metres, where each hand takes hold. */
  readonly gripFront: [number, number, number]
  readonly gripBack: [number, number, number]
  time: number
  /** Extra turning of the loose board, and about which of its axes. */
  whirl: number
  whirlAbout: Whirl
  /** Seconds since a signature trick began, or null. */
  signature: number | null
  grab: Grab | null
  jumps: number
  wasAirborne: boolean
  landed: number
  cheering: number
}

type Grab = 'indy' | 'method' | 'nose' | 'tail'
const GRABS: Record<'flip' | 'spin', readonly Grab[]> = { flip: ['indy', 'method'], spin: ['nose', 'tail'] }

export function createPoser(): Poser {
  return {
    pose: { ...REST }, speeds: { ...REST, strapped: 0 }, wanted: { ...REST }, gripFront: [0, 0, 0], gripBack: [0, 0, 0],
    time: 0, whirl: 0, whirlAbout: null, signature: null, grab: null, jumps: 0, wasAirborne: false, landed: 0, cheering: 0,
  }
}

const FULL = Math.PI * 2
/** Board turns per second in a signature trick. */
const WHIRL_SPEED = FULL * 1.9
const CHEER_SECONDS = 1.3
const BOARD_EDGE = 0.27

type Put = (parts: Partial<Pose>) => void

function ride(put: Put, { bankRoll, speed, casting }: Doing, time: number): void {
  const pace = Math.min(speed / 24, 1)
  const turn = Math.max(-1, Math.min(1, bankRoll / 0.5))
  // Knees soak up the snow, faster as the ride gets faster.
  const bumps = Math.sin(time * 9) * 0.05 * pace + Math.sin(time * 14.3) * 0.03 * pace
  const breath = Math.sin(time * 2.2)
  put({
    crouch: 0.2 + pace * 0.22 + Math.abs(turn) * 0.16 + bumps + breath * 0.02,
    hipX: -0.02 - pace * 0.02,
    lean: 0.1 + pace * 0.24 + turn * 0.12,
    side: turn * 0.1 + Math.sin(time * 4.1) * 0.03 * pace,
    twist: -0.22 - pace * 0.15,
    look: -0.5 - pace * 0.2,
    nod: -0.08 - pace * 0.12 + breath * 0.02,
    tilt: -turn * 0.12,
    outFront: 0.25 + pace * 0.4 + turn * 0.4 + Math.sin(time * 5.3) * 0.12 * pace + breath * 0.04,
    outBack: 0.25 + pace * 0.5 - turn * 0.4 + Math.sin(time * 5.3 + 2) * 0.12 * pace + breath * 0.04,
    swingFront: 0.25, swingBack: -0.1 - pace * 0.2,
    tailSide: -turn * 0.5 + Math.sin(time * 3.4) * 0.14, tailUp: pace * 0.2 + Math.sin(time * 5) * 0.06,
  })
  // An arm thrown out towards the snow it moves.
  if (casting) put({ outFront: 1 + Math.sin(time * 26) * 0.05, swingFront: 0.1, outBack: 0.9, lean: 0.35, crouch: 0.42, twist: -0.5 })
}

function fly(put: Put, time: number): void {
  put({
    crouch: 0.4, boardY: 0.1, lean: 0.25, nod: -0.05, twist: -0.15,
    outFront: 1.05 + Math.sin(time * 8) * 0.22, outBack: 1.15 + Math.sin(time * 8 + 1.7) * 0.22,
    swingFront: 0.2, swingBack: 0.1, tailUp: 0.5,
  })
}

function hold(put: Put, { gripFront, gripBack }: Poser, grab: Grab): void {
  const grip = (hand: [number, number, number], x: number, z: number) => { hand[0] = x; hand[1] = 0.1; hand[2] = z }
  if (grab === 'indy') {
    grip(gripBack, BOARD_EDGE, 0.05)
    put({ crouch: 0.8, boardY: 0.24, boardTipZ: 0.3, lean: 0.55, side: 0.1, twist: 0.45, holdBack: 1, outFront: 1.7, swingFront: -0.2, look: -0.6, nod: 0.1 })
  } else if (grab === 'method') {
    grip(gripFront, -BOARD_EDGE, 0.2)
    put({ crouch: 0.75, boardY: 0.28, boardTipZ: -0.55, boardTipY: 0.35, boardX: -0.12, lean: -0.3, side: 0.2, twist: -0.4, holdFront: 1, outBack: 1.75, swingBack: 0.2, look: -0.8 })
  } else if (grab === 'nose') {
    grip(gripFront, 0.05, 1.0)
    put({ crouch: 0.7, boardY: 0.22, boardTipX: -0.5, side: 0.5, lean: 0.25, twist: -0.4, holdFront: 1, outBack: 1.6, swingBack: 0, look: -0.9 })
  } else {
    grip(gripBack, 0.05, -1.0)
    put({ crouch: 0.7, boardY: 0.22, boardTipX: 0.5, side: -0.5, lean: 0.25, twist: 0.35, holdBack: 1, outFront: 1.6, swingFront: 0, look: 0.4 })
  }
}

/** The board comes off, and everyone has their own idea of what to do with it. */
const SIGNATURES: Record<SignatureId, { readonly about: Whirl; readonly strike: (put: Put, poser: Poser, u: number) => void }> = {
  belly: {
    about: null,
    strike: (put, _, u) => put({
      strapped: 0, crouch: 0, hipY: 0.05, tipX: Math.PI / 2, tipY: -Math.PI / 2, boardY: 0, hipZ: -0.08,
      lean: -0.3, twist: 0, look: 0, nod: -0.6, outFront: 0.9 + Math.sin(u * 20) * 0.5, outBack: 0.9 + Math.sin(u * 20) * 0.5, swingFront: 0, swingBack: 0,
      side: Math.sin(u * 10) * 0.12, tailUp: 0.5,
    }),
  },
  twirl: {
    about: 'x',
    strike: (put, { gripBack }, u) => {
      gripBack[0] = gripBack[1] = gripBack[2] = 0
      put({
        strapped: 0, crouch: 0.1, boardX: 0.55, boardY: 1.75, boardZ: -0.55, boardTipZ: Math.PI / 2, holdBack: 1,
        lean: -0.15, side: -0.15, twist: 0, look: 0, nod: -0.2, tilt: 0.3, outFront: 1.6 + Math.sin(u * 9) * 0.3, swingFront: 0.3, tailSide: Math.sin(u * 12) * 0.6, tailUp: 0.4,
      })
    },
  },
  kickflip: {
    about: 'z',
    strike: (put, _, u) => put({
      strapped: 0, crouch: 0.9, hipY: 0.16, boardY: -0.25, lean: 0.45, twist: -0.1, look: -0.1, nod: 0.4,
      outFront: 1.35 + Math.sin(u * 16) * 0.15, outBack: 1.35 - Math.sin(u * 16) * 0.15, swingFront: 0.2, swingBack: 0.2,
    }),
  },
  guitar: {
    about: null,
    strike: (put, { gripFront, gripBack }, u) => {
      const strum = Math.sin(u * 30)
      gripFront[0] = 0; gripFront[1] = 0.14; gripFront[2] = 0.75
      gripBack[0] = strum * 0.16; gripBack[1] = 0.14; gripBack[2] = -0.35
      put({
        strapped: 0, crouch: 0.35, boardX: 0.62, boardY: 0.75, boardZ: 0.05, boardTipZ: -Math.PI / 2, boardTipX: -0.45, holdFront: 1, holdBack: 1,
        lean: -0.25, twist: 0, look: 0, nod: 0.15 + Math.sin(u * 22) * 0.4, tilt: 0.15, side: -0.1,
      })
    },
  },
  handstand: {
    about: null,
    strike: (put, { gripFront, gripBack }, u) => {
      gripFront[0] = gripBack[0] = 0
      gripFront[1] = gripBack[1] = 0.13
      gripFront[2] = 0.42; gripBack[2] = -0.42
      put({
        strapped: 0, crouch: 0, tipX: Math.PI + Math.sin(u * 7) * 0.08, hipY: 0.5, holdFront: 1, holdBack: 1,
        lean: 0, twist: 0, look: 0, nod: -0.5, tailSide: Math.sin(u * 9) * 0.5,
      })
    },
  },
  helicopter: {
    about: 'y',
    strike: (put, { gripFront, gripBack }, u) => {
      gripFront[0] = gripFront[1] = gripBack[0] = gripBack[1] = 0
      gripFront[2] = 0; gripBack[2] = 0
      put({
        strapped: 0, crouch: 0.1, boardY: 2.0, holdFront: 1, holdBack: 1, lean: 0, twist: Math.sin(u * 9) * 0.2, look: 0, nod: -0.35,
        side: Math.sin(u * 9) * 0.12, tailUp: 0.6,
      })
    },
  },
}

function cheer(put: Put, time: number): void {
  const pump = Math.sin(time * 15) * 0.35
  put({ outBack: 1.65 + pump, outFront: 1.55 - pump * 0.6, swingBack: 0.2, lean: -0.05, nod: -0.25, crouch: 0.2 + Math.abs(Math.sin(time * 7.5)) * 0.22, tailSide: Math.sin(time * 15) * 0.5 })
}

/** The jump's two or more turns make it a signature trick. */
export const isSignature = (flips: number, spins: number) => flips + spins >= 2

/** Works out where every part should be, then moves it there like something with weight. Call once per frame. */
export function stepPose(poser: Poser, doing: Doing, signature: SignatureId, dt: number): Pose {
  const { pose, speeds, wanted } = poser
  poser.time += dt
  if (doing.airborne && !poser.wasAirborne) {
    poser.jumps += 1
    poser.grab = null
  }
  poser.wasAirborne = doing.airborne
  if (doing.landed !== poser.landed) {
    poser.landed = doing.landed
    poser.cheering = CHEER_SECONDS
  }
  poser.cheering = Math.max(0, poser.cheering - dt)

  Object.assign(wanted, REST)
  const put: Put = (parts) => { Object.assign(wanted, parts) }
  ride(put, doing, poser.time)
  const tricking = doing.airborne && !doing.bracing && doing.flips + doing.spins > 0
  const big = tricking && isSignature(doing.flips, doing.spins)
  poser.signature = big ? (poser.signature ?? 0) + dt : null
  if (big) {
    const { about, strike } = SIGNATURES[signature]
    poser.whirlAbout = about
    if (about) poser.whirl += WHIRL_SPEED * dt
    strike(put, poser, poser.signature!)
  } else if (tricking) {
    const grabs = GRABS[doing.flips > 0 ? 'flip' : 'spin']
    poser.grab ??= grabs[poser.jumps % grabs.length]
    fly(put, poser.time)
    hold(put, poser, poser.grab)
  } else if (doing.airborne) {
    fly(put, poser.time)
  } else if (poser.cheering > 0) {
    cheer(put, poser.time)
  }
  // Reaching for the snow with bent knees, arms wide.
  if (doing.bracing) put({ crouch: 0.3, boardY: 0, outFront: 1, outBack: 1, swingFront: 0.1, swingBack: 0.1, lean: 0.2 })
  if (!big) {
    // A loose board finishes its turn the short way.
    const home = Math.round(poser.whirl / FULL) * FULL
    poser.whirl = home + (poser.whirl - home) * Math.exp(-20 * dt)
    if (Math.abs(poser.whirl - home) < 0.01) poser.whirl = 0
  }

  // Small steps, so a slow frame cannot shake the springs apart.
  const steps = Math.max(1, Math.ceil(dt / (1 / 60) - 1e-6))
  const h = dt / steps
  for (const part of PARTS) {
    if (EXACT.has(part)) {
      pose[part] += (wanted[part] - pose[part]) * (1 - Math.exp(-(doing.airborne && !doing.bracing ? 14 : 20) * dt))
      continue
    }
    const stiff = part.startsWith('tail') ? 70 : part === 'crouch' ? 260 : 190
    const damp = 2 * Math.sqrt(stiff) * (part.startsWith('tail') ? 0.35 : 0.62)
    for (let i = 0; i < steps; i += 1) {
      speeds[part] += (stiff * (wanted[part] - pose[part]) - damp * speeds[part]) * h
      pose[part] += speeds[part] * h
    }
  }
  return pose
}
