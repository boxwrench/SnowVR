import * as THREE from 'three'
import { createSkinNet, reachFrom } from './surfaceReach'

/** `Front` is the arm or leg nearer the nose of the board, +Z. */
export const BONES = [
  'hips', 'chest', 'head', 'armFront', 'foreFront', 'armBack', 'foreBack',
  'thighFront', 'shinFront', 'footFront', 'thighBack', 'shinBack', 'footBack', 'tail',
] as const
export type BoneName = typeof BONES[number]

type Point = readonly [x: number, y: number, z: number]

/** Where a body bends, measured on its model: one unit tall, centred, facing +X. Limbs are given for +Z and mirrored. */
export interface Rig {
  readonly neck: number
  readonly hip: Point
  readonly ankle: Point
  readonly shoulder: Point
  readonly hand: Point
  /** Seen from the front, the gap between the arm and the body, from the armpit down: how far out, and at what height. */
  readonly gap: readonly (readonly [out: number, y: number])[]
  /** From root to tip. */
  readonly tail: readonly Point[]
}

export const RIGS: Record<string, Rig> = {
  penguin: {
    neck: 0.1, hip: [0.04, -0.29, 0.1], ankle: [0.05, -0.44, 0.12], shoulder: [0, 0.08, 0.13], hand: [0, -0.21, 0.32], gap: [[0.165, -0.06], [0.2, -0.11], [0.235, -0.25]],
    tail: [[-0.12, -0.24, 0], [-0.25, -0.27, 0]],
  },
  fox: {
    neck: 0.12, hip: [0.14, -0.15, 0.08], ankle: [0.18, -0.42, 0.12], shoulder: [0.18, 0.05, 0.12], hand: [0.21, -0.12, 0.28], gap: [[0.176, -0.05], [0.185, -0.1], [0.2, -0.2]],
    tail: [[0.02, -0.12, 0], [-0.18, -0.18, 0], [-0.35, 0, 0], [-0.3, 0.16, 0]],
  },
  hare: {
    neck: 0.05, hip: [0.04, -0.2, 0.08], ankle: [0.05, -0.42, 0.11], shoulder: [0.02, 0.01, 0.11], hand: [0.08, -0.2, 0.25], gap: [[0.135, -0.05], [0.16, -0.11], [0.17, -0.14], [0.185, -0.22]],
    tail: [[-0.1, -0.16, 0], [-0.17, -0.17, 0]],
  },
  bear: {
    neck: 0.1, hip: [0, -0.22, 0.1], ankle: [0, -0.42, 0.13], shoulder: [0, 0.05, 0.17], hand: [0.04, -0.17, 0.32], gap: [[0.205, -0.03], [0.213, -0.06], [0.229, -0.12], [0.235, -0.2]],
    tail: [],
  },
  seal: {
    neck: 0.09, hip: [0.08, -0.25, 0.11], ankle: [0.12, -0.43, 0.13], shoulder: [0.02, 0.04, 0.16], hand: [0.05, -0.22, 0.33], gap: [[0.18, -0.05], [0.19, -0.1], [0.225, -0.17], [0.25, -0.25]],
    tail: [[-0.08, -0.24, 0], [-0.33, -0.37, 0]],
  },
  owl: {
    neck: 0.1, hip: [0.02, -0.31, 0.12], ankle: [0.04, -0.44, 0.13], shoulder: [0, 0.05, 0.22], hand: [0, -0.26, 0.38], gap: [[0.225, -0.02], [0.24, -0.07], [0.268, -0.14], [0.3, -0.28]],
    tail: [[-0.12, -0.31, 0], [-0.25, -0.36, 0]],
  },
}

const smooth = (from: number, to: number, value: number) => THREE.MathUtils.smoothstep(value, from, to)
const middle = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]
export const kneeOf = (rig: Rig): Point => middle(rig.hip, rig.ankle)
export const elbowOf = (rig: Rig): Point => middle(rig.shoulder, rig.hand)
const between = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
const tailLength = ({ tail }: Rig) => Math.max(1e-3, tail.slice(1).reduce((sum, point, i) => sum + between(tail[i], point), 0))
/** The chest turns about here, a little above the hips. */
const waistOf = (rig: Rig) => rig.hip[1] + (rig.neck - rig.hip[1]) * 0.35

/** Below the hand there are only boots, however far out they stand. */
const BELOW_HAND = 0.13

/** How far outside the gap a point is: more than 0 is arm. */
function outsideGap({ gap, hand }: Rig, y: number, side: number): number {
  if (y < hand[1] - BELOW_HAND) return -1
  let i = 1
  while (i < gap.length - 1 && y < gap[i][1]) i += 1
  const [[fromOut, fromY], [toOut, toY]] = [gap[i - 1], gap[i]]
  // Straight up from the armpit, and on down past the last measure.
  return side - fromOut - (toOut - fromOut) * Math.max(0, (y - fromY) / (toY - fromY))
}

/** How far down the arm a point is, 0 at the shoulder to 1 at the hand. */
function downArm({ shoulder: a, hand: b }: Rig, x: number, y: number, side: number): number {
  const [ux, uy, uz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
  return ((x - a[0]) * ux + (y - a[1]) * uy + (side - a[2]) * uz) / (ux * ux + uy * uy + uz * uz)
}

/**
 * How much each bone moves a point of the skin, in the order of `BONES`. They
 * add up to 1. `fromTail` is the distance along the skin from the tip of the
 * tail, which may curl up close to the hair but is a long way round from it.
 */
export function skinWeights(rig: Rig, x: number, y: number, z: number, fromTail: number, out: number[] = []): number[] {
  out.length = BONES.length
  out.fill(0)
  const front = z >= 0
  const side = Math.abs(z)
  let left = 1
  const give = (bone: BoneName, share: number) => { out[BONES.indexOf(bone)] += share }

  // The tail first: it may curl up past the arms and the head.
  const tail = 1 - smooth(0.75, 1.1, fromTail / tailLength(rig))
  give('tail', tail)
  left -= tail

  const head = smooth(rig.neck - 0.035, rig.neck + 0.035, y)
  // Loose at the shoulder. Below the armpit a point is on the arm or it is not.
  const armpit = rig.gap[0][1]
  const soft = 0.003 + 0.065 * smooth(armpit - 0.01, armpit + 0.07, y)
  const arm = (1 - head) * smooth(-soft, soft, outsideGap(rig, y, side))
  const fore = smooth(0.2, 0.8, downArm(rig, x, y, side))
  give(front ? 'armFront' : 'armBack', left * arm * (1 - fore))
  give(front ? 'foreFront' : 'foreBack', left * arm * fore)
  left *= 1 - arm

  give('head', left * head)
  left *= 1 - head

  const waist = waistOf(rig)
  const chest = smooth(waist - 0.09, waist + 0.09, y)
  give('chest', left * chest)
  left *= 1 - chest

  const [, hipY] = rig.hip
  const [, ankleY] = rig.ankle
  const leg = 1 - smooth(hipY - 0.045, hipY + 0.045, y)
  give('hips', left * (1 - leg))
  left *= leg
  const kneeY = kneeOf(rig)[1]
  const bend = Math.min(0.05, (hipY - ankleY) * 0.3)
  const shin = 1 - smooth(kneeY - bend, kneeY + bend, y)
  const foot = 1 - smooth(ankleY - 0.02, ankleY + 0.02, y)
  // The seat of the trousers is shared, so it does not tear down the middle.
  const near = 0.5 + 0.5 * smooth(0, 0.035, side)
  for (const [half, share] of [[front, near], [!front, 1 - near]] as const) {
    give(half ? 'thighFront' : 'thighBack', left * share * (1 - shin))
    give(half ? 'shinFront' : 'shinBack', left * share * shin * (1 - foot))
    give(half ? 'footFront' : 'footBack', left * share * foot)
  }
  return out
}

export type Bones = Record<BoneName, THREE.Bone>

/** A skeleton at rest, standing in the same space as the model. */
export function createBones(rig: Rig): Bones {
  const bones = Object.fromEntries(BONES.map((name) => {
    const bone = new THREE.Bone()
    bone.name = name
    return [name, bone]
  })) as Bones
  const at = new Map<BoneName, Point>()
  const add = (name: BoneName, point: Point, parent?: BoneName) => {
    at.set(name, point)
    const from = parent ? at.get(parent)! : [0, 0, 0]
    bones[name].position.set(point[0] - from[0], point[1] - from[1], point[2] - from[2])
    if (parent) bones[parent].add(bones[name])
  }
  const middleX = rig.hip[0]
  add('hips', [middleX, rig.hip[1], 0])
  add('chest', [middleX, waistOf(rig), 0], 'hips')
  add('head', [middleX, rig.neck, 0], 'chest')
  add('tail', rig.tail[0] ?? [middleX, rig.hip[1], 0], 'hips')
  for (const [end, sign] of [['Front', 1], ['Back', -1]] as const) {
    const on = ([x, y, z]: Point): Point => [x, y, z * sign]
    add(`arm${end}`, on(rig.shoulder), 'chest')
    add(`fore${end}`, on(elbowOf(rig)), `arm${end}`)
    add(`thigh${end}`, on(rig.hip), 'hips')
    add(`shin${end}`, on(kneeOf(rig)), `thigh${end}`)
    add(`foot${end}`, on(rig.ankle), `shin${end}`)
  }
  return bones
}

/** Some models' arms are stuck to their sides. The few triangles between the two would stretch like webbing, so they go. */
function cutLoose({ index, attributes }: THREE.BufferGeometry, armShare: Float32Array): number[] {
  const kept: number[] = []
  const count = index?.count ?? attributes.position.count
  for (let i = 0; i < count; i += 3) {
    const corners = [i, i + 1, i + 2].map((corner) => index?.getX(corner) ?? corner)
    const shares = corners.map((corner) => armShare[corner])
    if (Math.min(...shares) >= 0 && Math.max(...shares) - Math.min(...shares) > 0.4) continue
    kept.push(...corners)
  }
  return kept
}

/** Marks each point of a model with the four bones that move it most. The model itself is left alone. */
export function skinGeometry(source: THREE.BufferGeometry, rig: Rig): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry()
  for (const [name, attribute] of Object.entries(source.attributes)) geometry.setAttribute(name, attribute)
  const { position } = source.attributes
  const net = createSkinNet(source)
  const fromTail = reachFrom(net, rig.tail[rig.tail.length - 1] ?? [0, 9, 0], 0.1, tailLength(rig) * 1.1)
  const indices = new Uint8Array(position.count * 4)
  const shares = new Float32Array(position.count * 4)
  const weights: number[] = []
  /** Share of the arm in each point, or -1 above the armpit. */
  const armShare = new Float32Array(position.count)
  for (let i = 0; i < position.count; i += 1) {
    const z = position.getZ(i)
    skinWeights(rig, position.getX(i), position.getY(i), z, fromTail[net.pointOf[i]], weights)
    const side = z >= 0 ? 'Front' : 'Back'
    const low = position.getY(i) < rig.gap[0][1]
    armShare[i] = low ? weights[BONES.indexOf(`arm${side}`)] + weights[BONES.indexOf(`fore${side}`)] : -1
    let total = 0
    for (let slot = 0; slot < 4; slot += 1) {
      let best = 0
      for (let bone = 1; bone < weights.length; bone += 1) if (weights[bone] > weights[best]) best = bone
      indices[i * 4 + slot] = best
      shares[i * 4 + slot] = Math.max(0, weights[best])
      total += shares[i * 4 + slot]
      weights[best] = -1
    }
    for (let slot = 0; slot < 4; slot += 1) shares[i * 4 + slot] /= total
  }
  geometry.setIndex(cutLoose(source, armShare))
  geometry.setAttribute('skinIndex', new THREE.BufferAttribute(indices, 4))
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(shares, 4))
  return geometry
}
