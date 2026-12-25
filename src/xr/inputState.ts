export interface ButtonState {
  readonly pressed: boolean
}

export interface GamepadState {
  readonly axes: ReadonlyArray<number>
  readonly buttons: ReadonlyArray<ButtonState | undefined>
}

export interface QuestInputState {
  readonly turn: number
  readonly forward: number
  readonly boost: boolean
  /** In the air, the same two buttons do tricks. */
  readonly flip: boolean
  readonly spin: boolean
  readonly casting: boolean
  readonly jump: boolean
  /** Opens and closes the menu. */
  readonly menu: boolean
}

export interface MovementKeyState {
  forward: boolean
  backward: boolean
  left: boolean
  right: boolean
  boost: boolean
  spin: boolean
  jump: boolean
  /** Pressed since `takeJump` last looked, even if already let go. */
  jumpTapped: boolean
}

export interface SurferTelemetry {
  readonly speed: number
  readonly carvingIntensity: number
  readonly isCasting: boolean
}

/** KeyboardEvent.code values, so casting survives layout and modifier changes. */
const CAST_CODES = new Set(['KeyE', 'ShiftLeft', 'ShiftRight'])

export function isCastingCode(code: string): boolean {
  return CAST_CODES.has(code)
}

export function updateCastingKeys(pressedKeys: Set<string>, code: string, pressed: boolean): boolean {
  if (!isCastingCode(code)) return pressedKeys.size > 0

  if (pressed) pressedKeys.add(code)
  else pressedKeys.delete(code)
  return pressedKeys.size > 0
}

export function createMovementKeyState(): MovementKeyState {
  return {
    forward: false,
    backward: false,
    left: false,
    right: false,
    boost: false,
    spin: false,
    jump: false,
    jumpTapped: false,
  }
}

export function updateMovementKey(state: MovementKeyState, key: string, pressed: boolean): boolean {
  switch (key.toLowerCase()) {
    case 'w':
    case 'arrowup':
      state.forward = pressed
      return true
    case 's':
    case 'arrowdown':
      state.backward = pressed
      return true
    case 'a':
    case 'arrowleft':
      state.left = pressed
      return true
    case 'd':
    case 'arrowright':
      state.right = pressed
      return true
    case ' ':
      state.boost = pressed
      return true
    case 'q':
      state.spin = pressed
      return true
    case 'j':
      if (pressed && !state.jump) state.jumpTapped = true
      state.jump = pressed
      return true
    default:
      return false
  }
}

export function resetMovementKeys(state: MovementKeyState): void {
  state.forward = false
  state.backward = false
  state.left = false
  state.right = false
  state.boost = false
  state.spin = false
  state.jump = false
  state.jumpTapped = false
}

/** True once for each press, however short: a tap can begin and end between two frames. */
export function takeJump(state: MovementKeyState): boolean {
  const tapped = state.jumpTapped
  state.jumpTapped = false
  return tapped
}

function sampleThumbstick(gamepad: GamepadState | undefined): { x: number; y: number } {
  if (!gamepad) return { x: 0, y: 0 }
  const { axes } = gamepad
  return {
    x: axes.length > 2 && Math.abs(axes[2] ?? 0) > 0.1 ? axes[2] ?? 0 : axes[0] ?? 0,
    y: axes.length > 3 && Math.abs(axes[3] ?? 0) > 0.1 ? axes[3] ?? 0 : axes[1] ?? 0,
  }
}

const DEAD_ZONE = 0.15
/** A full sideways push turns the board at this share of its fastest. */
const FULL_TURN = 0.75

/** Gentle near the middle, for small corrections, and with no jump where the dead zone ends. */
function shapeTurn(x: number): number {
  const reach = Math.max(0, Math.min(1, (Math.abs(x) - DEAD_ZONE) / (1 - DEAD_ZONE)))
  return x === 0 || reach === 0 ? 0 : -Math.sign(x) * Math.pow(reach, 1.4) * FULL_TURN
}

/** Full pace comes well before the rim, so leaning the stick into a turn does not slow the board. */
function shapeForward(y: number): number {
  const reach = Math.max(0, Math.min(1, (Math.abs(y) - DEAD_ZONE) / (0.65 - DEAD_ZONE)))
  return reach === 0 ? 0 : -Math.sign(y) * reach
}

export function sampleQuestInput(
  leftGamepad: GamepadState | undefined,
  rightGamepad: GamepadState | undefined,
): QuestInputState {
  const thumbstick = sampleThumbstick(leftGamepad)
  return {
    turn: shapeTurn(thumbstick.x),
    forward: shapeForward(thumbstick.y),
    flip: Boolean(leftGamepad?.buttons[0]?.pressed),
    spin: Boolean(leftGamepad?.buttons[1]?.pressed),
    boost: Boolean(leftGamepad?.buttons[0]?.pressed || leftGamepad?.buttons[1]?.pressed),
    casting: Boolean(rightGamepad?.buttons[0]?.pressed),
    jump: Boolean(rightGamepad?.buttons[4]?.pressed),
    menu: Boolean(leftGamepad?.buttons[4]?.pressed || leftGamepad?.buttons[5]?.pressed),
  }
}

export interface PowerChoice {
  nextHeld: boolean
}

export function createPowerChoice(): PowerChoice {
  return { nextHeld: false }
}

const FLICK = 0.6

/**
 * Which power the right hand asks for, as an index. The stick goes straight to
 * one (up, right, down, left); B steps on to the next. Powers not yet learned
 * are passed over.
 */
export function choosePower(
  state: PowerChoice,
  rightGamepad: GamepadState | undefined,
  current: number,
  learned: readonly boolean[],
): number {
  const next = Boolean(rightGamepad?.buttons[5]?.pressed)
  const step = next && !state.nextHeld
  state.nextHeld = next
  const { x, y } = sampleThumbstick(rightGamepad)
  let chosen = current
  if (Math.hypot(x, y) > FLICK) {
    if (Math.abs(y) >= Math.abs(x)) chosen = y < 0 ? 0 : 2
    else chosen = x > 0 ? 1 : 3
  } else if (step) {
    do chosen = (chosen + 1) % learned.length
    while (!learned[chosen] && chosen !== current)
  }
  return learned[chosen] ? chosen : current
}

export function shouldEmitTelemetry(
  previous: SurferTelemetry | undefined,
  next: SurferTelemetry,
  now: number,
  lastEmissionTime: number,
  intervalMs = 100,
): boolean {
  return previous === undefined || previous.isCasting !== next.isCasting || now - lastEmissionTime >= intervalMs
}
