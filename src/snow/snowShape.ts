import { MAX_DUG_UNITS, MAX_RAISED_UNITS, METRES_PER_BERM_UNIT, METRES_PER_DEPRESSION_UNIT } from './slide'

export type PowerId = 'raise' | 'push' | 'carve' | 'freeze'

/** One piece of snow a power is making. `x`, `z` is its near end; it runs along `heading`. */
export interface SnowShape {
  kind: PowerId
  x: number
  z: number
  heading: number
  length: number
  width: number
  height: number
  /** Seconds since it was cast. */
  age: number
}

/** What a shape wants at one point. Metres for `raise` and `dig`, otherwise 0 to 1. */
export interface ShapeSample {
  raise: number
  dig: number
  /** Raised snow swept away. */
  clear: number
  /** Trenches filled in. */
  fill: number
  ice: number
  packed: number
}

export const GROW_SECONDS = 0.28

/** 0 to 1 over the growing time. Fast at first, so a cast is felt at once. */
export function growth(age: number): number {
  const left = 1 - Math.max(0, Math.min(1, age / GROW_SECONDS))
  return 1 - left * left
}

/** Metres of fall beyond a ramp's lip, and of soft edge around every shape. */
const LIP_DROP = 1.2
const MARGIN = 5
const CHANNEL_EXIT = 4.2
/** Metres a channel is dug for each metre its banks rise. */
const DIG_FOR_BANK = 1.125
/** Existing depth, in depression units, over which a new bank gives way to an old channel. */
export const BANK_FADE_FROM = 0.3
export const BANK_FADE_TO = 0.8
/** Order matters: the index is the shape's kind in the shader. */
export const SHAPE_KINDS: readonly PowerId[] = ['raise', 'push', 'carve', 'freeze']

const FULL_SIZE: Record<PowerId, { length: number; width: number; height: number }> = {
  raise: { length: 10, width: 6, height: 6 },
  push: { length: 24, width: 5, height: 0 },
  carve: { length: 4, width: 6, height: 1.6 },
  freeze: { length: 4, width: 3.5, height: 0 },
}

/** `strength` runs from 0 to 1 and scales a ramp; the other shapes only have one size. */
export function createShape(
  kind: PowerId,
  x: number,
  z: number,
  heading: number,
  strength: number,
  out: SnowShape = {} as SnowShape,
): SnowShape {
  const { length, width, height } = FULL_SIZE[kind]
  const size = kind === 'raise' ? Math.max(0.35, Math.min(1, strength)) : 1
  out.kind = kind
  out.x = x
  out.z = z
  out.heading = heading
  out.length = length * size
  out.width = width
  out.height = height * size
  out.age = 0
  return out
}

/** Grows a ramp to a strength, no longer than `room` metres. False if it is already that big. */
export function resizeRamp(shape: SnowShape, strength: number, room: number): boolean {
  const { length, height } = FULL_SIZE.raise
  const size = Math.min(1, strength, room / length)
  if (size * length <= shape.length) return false
  shape.length = size * length
  shape.height = size * height
  return true
}

/** Radius around the near end that encloses everything a shape touches. */
export function shapeReach(shape: SnowShape): number {
  return Math.hypot(shape.length + MARGIN, shape.width / 2 + MARGIN)
}

function ease(from: number, to: number, value: number): number {
  const t = Math.max(0, Math.min(1, (value - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

/**
 * Evaluates a shape at a point whose removable drift is `drift` metres deep, and
 * which is glacier ice as far as `river` says, 0 to 1.
 * The GLSL below is the same formula: change both together. Shapes describe a
 * target rather than an amount to add, so applying one repeatedly never piles up.
 */
export function evaluateShape(
  shape: SnowShape,
  x: number,
  z: number,
  drift: number,
  out: ShapeSample,
  river = 0,
): void {
  const sin = Math.sin(shape.heading)
  const cos = Math.cos(shape.heading)
  const u = (x - shape.x) * sin + (z - shape.z) * cos
  const v = Math.abs((x - shape.x) * cos - (z - shape.z) * sin)
  const grown = growth(shape.age)
  const { length, height } = shape
  const half = shape.width / 2
  out.raise = 0
  out.dig = 0
  out.clear = 0
  out.fill = 0
  out.ice = 0
  out.packed = 0

  if (shape.kind === 'raise') {
    const across = 1 - ease(half - 0.6, half + 1.6, v)
    const climb = Math.pow(Math.max(0, Math.min(1, u / length)), 1.2)
    const drop = 1 - Math.max(0, Math.min(1, (u - length) / LIP_DROP))
    const profile = climb * drop * across * grown
    out.raise = Math.max(0, height * profile - drift)
    out.fill = profile > 0 ? across * grown : 0
    out.packed = profile > 0.02 ? 1 : 0
  } else if (shape.kind === 'push') {
    // The clearing sweeps forward like the shockwave that makes it.
    const front = length * grown
    const inside = (1 - ease(half - 0.2, half + 0.7, v)) * ease(-0.8, 0.2, u) * (1 - ease(front - 1, front, u))
    out.clear = inside
    out.dig = Math.max(drift, 0.2) * inside
    // Only a carved edge bites into ice.
    out.packed = river > 0.5 ? 0 : inside
  } else if (shape.kind === 'carve') {
    // The far end rises gently, or whoever rides in could never ride out.
    const along = ease(-1.4, 0, u) * (1 - ease(length, length + CHANNEL_EXIT, u)) * grown
    out.clear = (1 - ease(1.5, 2.5, v)) * along
    out.dig = height * DIG_FOR_BANK * out.clear
    out.raise = height * ease(2, half, v) * (1 - ease(half + 0.2, half + 1.5, v)) * along
    out.packed = v < (river > 0.5 ? half : half + 1.5) && along > 0.02 ? 1 : 0
  } else {
    out.ice = (1 - ease(half - 0.4, half + 0.2, v)) * ease(-0.6, 0, u) * (1 - ease(length, length + 0.6, u)) * grown
  }
}

export const MAX_SHAPES = 8

/** Declares the uniforms and `applyShapes`, which mirrors RideableDeformationField. */
export const snowShapeChunk = `
uniform int uShapeCount;
uniform vec4 uShapePlace[${MAX_SHAPES}]; // x, z, sin and cos of heading
uniform vec4 uShapeSize[${MAX_SHAPES}];  // length, half width, height, growth
uniform int uShapeKind[${MAX_SHAPES}];

vec4 applyShape(vec4 state, vec4 place, vec4 size, int kind, vec2 ground, float drift, float river) {
  vec2 d = ground - place.xy;
  float u = d.x * place.z + d.y * place.w;
  float v = abs(d.x * place.w - d.y * place.z);
  float len = size.x;
  float halfWidth = size.y;
  float grown = size.w;
  if (u < -${MARGIN.toFixed(1)} || u > len + ${MARGIN.toFixed(1)} || v > halfWidth + ${MARGIN.toFixed(1)}) return state;
  float raise = 0.0;
  float dig = 0.0;
  float sweep = 0.0;
  float fill = 0.0;
  float ice = 0.0;
  float packed = 0.0;
  if (kind == 0) {
    float across = 1.0 - smoothstep(halfWidth - 0.6, halfWidth + 1.6, v);
    float climb = u <= 0.0 ? 0.0 : pow(min(1.0, u / len), 1.2);
    float drop = 1.0 - clamp((u - len) / ${LIP_DROP.toFixed(1)}, 0.0, 1.0);
    float profile = climb * drop * across * grown;
    raise = max(0.0, size.z * profile - drift);
    fill = profile > 0.0 ? across * grown : 0.0;
    packed = profile > 0.02 ? 1.0 : 0.0;
  } else if (kind == 1) {
    float front = len * grown;
    float inside = (1.0 - smoothstep(halfWidth - 0.2, halfWidth + 0.7, v))
      * smoothstep(-0.8, 0.2, u) * (1.0 - smoothstep(front - 1.0, front, u));
    sweep = inside;
    dig = max(drift, 0.2) * inside;
    packed = river > 0.5 ? 0.0 : inside;
  } else if (kind == 2) {
    float along = smoothstep(-1.4, 0.0, u) * (1.0 - smoothstep(len, len + ${CHANNEL_EXIT.toFixed(1)}, u)) * grown;
    sweep = (1.0 - smoothstep(1.5, 2.5, v)) * along;
    dig = size.z * ${DIG_FOR_BANK.toFixed(3)} * sweep;
    raise = size.z * smoothstep(2.0, halfWidth, v) * (1.0 - smoothstep(halfWidth + 0.2, halfWidth + 1.5, v)) * along
      * (1.0 - smoothstep(${BANK_FADE_FROM.toFixed(1)}, ${BANK_FADE_TO.toFixed(1)}, state.r));
    packed = v < (river > 0.5 ? halfWidth : halfWidth + 1.5) && along > 0.02 ? 1.0 : 0.0;
  } else {
    ice = (1.0 - smoothstep(halfWidth - 0.4, halfWidth + 0.2, v))
      * smoothstep(-0.6, 0.0, u) * (1.0 - smoothstep(len, len + 0.6, u)) * grown;
  }
  state.g = max(min(state.g, ${MAX_RAISED_UNITS.toFixed(1)} * (1.0 - sweep)), raise / ${METRES_PER_BERM_UNIT.toFixed(1)});
  state.r = max(min(state.r, ${MAX_DUG_UNITS.toFixed(1)} * (1.0 - fill)), dig / ${METRES_PER_DEPRESSION_UNIT.toFixed(1)});
  state.b = max(min(state.b, 1.0 - 2.0 * packed), 2.0 * ice - 1.0);
  return state;
}

vec4 applyShapes(vec4 state, vec2 ground, float drift, float river) {
  for (int i = 0; i < ${MAX_SHAPES}; i++) {
    if (i >= uShapeCount) break;
    state = applyShape(state, uShapePlace[i], uShapeSize[i], uShapeKind[i], ground, drift, river);
  }
  return state;
}
`
