import * as THREE from 'three'
import type { Pose, Poser } from './pose'
import { type Bones, type Rig, elbowOf, kneeOf } from './rig'

/** Limbs may stretch this much, as in a cartoon, so short arms still reach the board. */
const LONGEST_ARM = 2
const LONGEST_LEG = 1.6
/** Where a body stands within its own unit height. */
const SOLE = -0.5

const vector = ([x, y, z]: readonly [number, number, number], side = 1) => new THREE.Vector3(x, y, z * side)

interface Limb {
  readonly end: 'Front' | 'Back'
  /** At rest: from one joint to the next. */
  readonly upperArm: THREE.Vector3
  readonly armAim: THREE.Vector3
  readonly armLength: number
  readonly thigh: THREE.Vector3
  readonly shin: THREE.Vector3
  readonly thighAim: THREE.Vector3
  readonly shinAim: THREE.Vector3
  /** The ankle's place over the board, from the sole's middle. */
  readonly ankle: THREE.Vector3
}

export interface Body {
  readonly rig: Rig
  readonly bones: Bones
  readonly limbs: readonly Limb[]
  readonly legLength: number
}

export function createBody(rig: Rig, bones: Bones): Body {
  const limbs = ([['Front', 1], ['Back', -1]] as const).map(([end, side]): Limb => {
    const [shoulder, elbow, hand] = [rig.shoulder, elbowOf(rig), rig.hand].map((at) => vector(at, side))
    const [hip, knee, ankle] = [rig.hip, kneeOf(rig), rig.ankle].map((at) => vector(at, side))
    const upperArm = elbow.clone().sub(shoulder)
    const thigh = knee.clone().sub(hip)
    const shin = ankle.clone().sub(knee)
    return {
      end, upperArm, armAim: hand.clone().sub(shoulder).normalize(), armLength: hand.distanceTo(shoulder),
      thigh, shin, thighAim: thigh.clone().normalize(), shinAim: shin.clone().normalize(),
      ankle: ankle.clone().sub(new THREE.Vector3(rig.ankle[0], SOLE, 0)),
    }
  })
  return { rig, bones, limbs, legLength: rig.hip[1] - rig.ankle[1] }
}

// Reused every frame: garbage here would be felt as judder in a headset.
const turn = new THREE.Quaternion()
const other = new THREE.Quaternion()
const euler = new THREE.Euler()
const hipAt = new THREE.Vector3()
const ankleAt = new THREE.Vector3()
const kneeAt = new THREE.Vector3()
const reach = new THREE.Vector3()
const bow = new THREE.Vector3()
const boardAt = new THREE.Vector3()
const boardTurn = new THREE.Quaternion()
const whirlTurn = new THREE.Quaternion()
const whirlAxis = new THREE.Vector3()
const footTurn = new THREE.Quaternion()
const chestTurn = new THREE.Quaternion()
const shoulderAt = new THREE.Vector3()

/** Where the board is, for drawing it and for holding on to it. */
export function placeBoard(poser: Poser, board: THREE.Object3D): void {
  const { pose, whirl, whirlAbout } = poser
  board.position.set(pose.boardX, pose.boardY, pose.boardZ)
  board.quaternion.setFromEuler(euler.set(pose.boardTipX, pose.boardTipY, pose.boardTipZ, 'XYZ'))
  if (whirlAbout && whirl !== 0) {
    whirlAxis.set(whirlAbout === 'x' ? 1 : 0, whirlAbout === 'y' ? 1 : 0, whirlAbout === 'z' ? 1 : 0)
    // Turned in the rider's space, so a baton spins flat whichever way it is held.
    if (whirlAbout === 'z') board.quaternion.multiply(whirlTurn.setFromAxisAngle(whirlAxis, whirl))
    else board.quaternion.premultiply(whirlTurn.setFromAxisAngle(whirlAxis, whirl))
  }
}

/**
 * Bends a body into a pose. `height` is the rider's, `feetY` where their soles
 * stand over the board, and `upright` how far the body tips to stay vertical on
 * a slope. Everything is worked out about the soles, in body heights.
 */
export function poseBody(body: Body, poser: Poser, board: THREE.Object3D, height: number, feetY: number, upright: number, bank: number): void {
  const { rig, bones, limbs, legLength } = body
  const pose: Pose = poser.pose
  const { hips, chest, head, tail } = bones
  const soleX = rig.ankle[0]
  const toBody = (at: THREE.Vector3) => at.setY(at.y - feetY).divideScalar(height)

  // ─── The body, over the feet ───
  hips.quaternion.setFromEuler(euler.set(pose.tipX, pose.tipY, pose.tipZ, 'XYZ'))
  hips.position.set(rig.hip[0] - soleX + pose.hipX, rig.hip[1] - SOLE - pose.crouch * legLength + pose.hipY, pose.hipZ)
  turn.setFromEuler(euler.set(upright, 0, bank, 'XYZ'))
  hips.position.applyQuaternion(turn)
  hips.quaternion.premultiply(turn)
  hips.position.x += soleX
  hips.position.y += SOLE
  chest.quaternion.setFromEuler(euler.set(pose.side, pose.twist, -pose.lean, 'YXZ'))
  head.quaternion.setFromEuler(euler.set(pose.tilt, pose.look, -pose.nod, 'YXZ'))
  tail.quaternion.setFromEuler(euler.set(0, pose.tailSide, -pose.tailUp, 'YXZ'))

  boardAt.copy(board.position)
  boardTurn.copy(board.quaternion)
  chestTurn.copy(hips.quaternion).multiply(chest.quaternion)
  shoulderAt.copy(chest.position).applyQuaternion(hips.quaternion).add(hips.position)

  for (const limb of limbs) {
    const { end, armAim, armLength } = limb
    // ─── Legs: the knee goes wherever hip and strap leave it ───
    const thigh = bones[`thigh${end}`]
    const shin = bones[`shin${end}`]
    const foot = bones[`foot${end}`]
    hipAt.copy(thigh.position).applyQuaternion(hips.quaternion).add(hips.position)
    ankleAt.copy(limb.ankle).multiplyScalar(height)
    ankleAt.y += feetY
    toBody(ankleAt.applyQuaternion(boardTurn).add(boardAt))
    ankleAt.x += soleX
    ankleAt.y += SOLE
    // Loose legs hang from the hips, bent at the knee.
    reach.copy(limb.ankle).setX(rig.ankle[0] - rig.hip[0]).setY(-legLength * (1 - pose.crouch * 0.7)).applyQuaternion(hips.quaternion).add(hipAt)
    ankleAt.lerp(reach.sub(limbSide(limb, rig, hips.quaternion)), 1 - pose.strapped)

    const upper = limb.thigh.length()
    const lower = limb.shin.length()
    reach.copy(ankleAt).sub(hipAt)
    const far = Math.max(1e-4, reach.length())
    const stretch = Math.min(LONGEST_LEG, Math.max(1, far / (upper + lower)))
    const a = upper * stretch
    const b = lower * stretch
    const along = THREE.MathUtils.clamp((far * far + a * a - b * b) / (2 * far), -a, a)
    const out = Math.sqrt(Math.max(0, a * a - along * along))
    reach.divideScalar(far)
    bow.set(1, 0, 0).applyQuaternion(hips.quaternion)
    bow.addScaledVector(reach, -bow.dot(reach)).normalize()
    kneeAt.copy(hipAt).addScaledVector(reach, along).addScaledVector(bow, out)

    turn.setFromUnitVectors(limb.thighAim, reach.copy(kneeAt).sub(hipAt).normalize())
    thigh.quaternion.copy(hips.quaternion).invert().multiply(turn)
    shin.position.copy(limb.thigh).multiplyScalar(stretch)
    other.setFromUnitVectors(limb.shinAim, reach.copy(ankleAt).sub(kneeAt).normalize())
    shin.quaternion.copy(turn).invert().multiply(other)
    foot.position.copy(limb.shin).multiplyScalar(stretch)
    footTurn.copy(boardTurn).slerp(hips.quaternion, 1 - pose.strapped)
    foot.quaternion.copy(other).invert().multiply(footTurn)

    // ─── Arms: held out, or holding on ───
    const front = end === 'Front'
    const arm = bones[`arm${end}`]
    const fore = bones[`fore${end}`]
    const raised = front ? pose.outFront : pose.outBack
    const holding = THREE.MathUtils.clamp(front ? pose.holdFront : pose.holdBack, 0, 1)
    arm.quaternion.setFromEuler(euler.set(front ? -raised : raised, 0, front ? pose.swingFront : pose.swingBack, 'ZXY'))
    fore.position.copy(limb.upperArm)
    fore.quaternion.setFromAxisAngle(whirlAxis.set(front ? 1 : -1, 0, 0), -0.25 * (1 - holding))
    if (holding > 0.001) {
      reach.fromArray(front ? poser.gripFront : poser.gripBack).applyQuaternion(boardTurn).add(boardAt)
      toBody(reach)
      reach.x += soleX
      reach.y += SOLE
      // Into the chest's space, from the shoulder.
      reach.sub(shoulderAt).applyQuaternion(turn.copy(chestTurn).invert()).sub(arm.position)
      const distance = Math.max(1e-4, reach.length())
      turn.setFromUnitVectors(armAim, reach.divideScalar(distance))
      arm.quaternion.slerp(turn, holding)
      const extra = THREE.MathUtils.clamp(distance, armLength * 0.75, armLength * LONGEST_ARM) - armLength
      fore.position.addScaledVector(armAim, extra * holding)
    }
  }
}

const sideways = new THREE.Vector3()
/** `ankle` is measured from the middle of the board; a loose leg is measured from its hip. */
function limbSide({ end }: Limb, rig: Rig, hipsTurn: THREE.Quaternion): THREE.Vector3 {
  return sideways.set(0, 0, (end === 'Front' ? 1 : -1) * rig.hip[2]).applyQuaternion(hipsTurn)
}

