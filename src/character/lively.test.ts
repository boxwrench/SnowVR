import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { CHARACTERS, type SignatureId } from './characters'
import { createPoser, type Doing, stepPose } from './pose'
import { createBody, placeBoard, poseBody } from './poseBody'
import { BONES, createBones, RIGS, skinGeometry, skinWeights } from './rig'

const DT = 1 / 72
const HEIGHT = 1.7
const FEET_Y = 0.12
const RIDING: Doing = { bankRoll: 0, speed: 14, airborne: false, bracing: false, casting: false, flips: 0, spins: 0, landed: 0 }
const everyone = CHARACTERS.map(({ id, name, signature }) => ({ id, name, signature, rig: RIGS[id] }))

/** A rider without skin, and where their joints end up over the board. */
function rider(id: string, signature: SignatureId) {
  const rig = RIGS[id]
  const bones = createBones(rig)
  const model = new THREE.Group()
  model.position.set(-rig.ankle[0] * HEIGHT, FEET_Y + HEIGHT / 2, 0)
  model.scale.setScalar(HEIGHT)
  model.add(bones.hips)
  const board = new THREE.Group()
  const body = createBody(rig, bones)
  const poser = createPoser()
  const go = (doing: Partial<Doing>, seconds: number, dt = DT) => {
    for (let t = 0; t < seconds; t += dt) {
      stepPose(poser, { ...RIDING, ...doing }, signature, dt)
      placeBoard(poser, board)
      poseBody(body, poser, board, HEIGHT, FEET_Y, 0, 0)
    }
    model.updateMatrixWorld(true)
    board.updateMatrixWorld(true)
  }
  /** Of a foot, seen from the board. */
  const foot = (end: 'Front' | 'Back') => board.worldToLocal(bones[`foot${end}`].getWorldPosition(new THREE.Vector3()))
  const hand = (end: 'Front' | 'Back') => {
    const at = new THREE.Vector3(...rig.hand).setZ(rig.hand[2] * (end === 'Front' ? 1 : -1))
    const elbow = new THREE.Vector3(...rig.shoulder).setZ(rig.shoulder[2] * (end === 'Front' ? 1 : -1)).lerp(at, 0.5)
    return board.worldToLocal(bones[`fore${end}`].localToWorld(at.sub(elbow)))
  }
  return { rig, bones, board, poser, go, foot, hand }
}

describe.each(everyone)('the body of $name', ({ id, signature, rig }) => {
  it('is wholly shared out between the bones, everywhere', () => {
    for (let x = -0.4; x <= 0.4; x += 0.1) for (let y = -0.5; y <= 0.5; y += 0.05) for (let z = -0.45; z <= 0.45; z += 0.05) {
      const weights = skinWeights(rig, x, y, z, 1)
      expect(weights).toHaveLength(BONES.length)
      expect(Math.min(...weights)).toBeGreaterThanOrEqual(0)
      expect(weights.reduce((sum, weight) => sum + weight, 0)).toBeCloseTo(1, 5)
    }
  })

  it('has hands that move with the arms, and a head and belly that do not', () => {
    const arms = (x: number, y: number, z: number) => BONES
      .reduce((sum, bone, i) => sum + (/^(arm|fore)/.test(bone) ? skinWeights(rig, x, y, z, 1)[i] : 0), 0)
    expect(arms(...rig.hand)).toBeGreaterThan(0.95)
    expect(arms(0.1, rig.neck + 0.2, rig.hand[2])).toBeLessThan(0.01)
    expect(arms(0.15, rig.hand[1], 0)).toBe(0)
    // Boots stand as wide as the hands hang.
    expect(arms(rig.ankle[0], -0.48, rig.hand[2])).toBe(0)
  })

  it('keeps both feet in the straps while riding, turning, casting, grabbing and cheering', () => {
    const { rig, go, foot } = rider(id, signature)
    const check = () => {
      for (const [end, side] of [['Front', 1], ['Back', -1]] as const) {
        const at = foot(end)
        expect(Math.abs(at.z - side * rig.ankle[2] * HEIGHT)).toBeLessThan(0.06)
        expect(Math.abs(at.x)).toBeLessThan(0.06)
      }
    }
    for (const doing of [
      {}, { bankRoll: 0.5, speed: 24 }, { bankRoll: -0.5, speed: 24 }, { casting: true }, { landed: 1 },
      { airborne: true, landed: 1 }, { airborne: true, flips: 1, landed: 1 }, { landed: 1 }, { airborne: true, flips: 1, landed: 1 },
      { landed: 1 }, { airborne: true, spins: 1, landed: 1 }, { landed: 1 }, { airborne: true, spins: 1, landed: 1 },
    ]) {
      go(doing, 0.6)
      check()
    }
  })

  it('takes hold of the board in a trick', () => {
    const { go, hand, poser } = rider(id, signature)
    go({ airborne: true, flips: 1 }, 0.6)
    const front = poser.pose.holdFront > 0.5
    const at = hand(front ? 'Front' : 'Back')
    expect(at.distanceTo(new THREE.Vector3(...(front ? poser.gripFront : poser.gripBack)))).toBeLessThan(0.3)
  })

  it('has the board back underfoot soon after a big trick, however it was cut short', () => {
    for (const seconds of [0.15, 0.4, 0.75, 1.3]) {
      const { go, board, poser } = rider(id, signature)
      go({ airborne: true, flips: 2 }, seconds)
      expect(poser.pose.strapped).toBeLessThan(0.2)
      go({ airborne: true, bracing: true, flips: 2 }, 0.25)
      expect(board.position.length()).toBeLessThan(0.06)
      expect(board.quaternion.angleTo(new THREE.Quaternion())).toBeLessThan(0.1)
      expect(poser.pose.strapped).toBeGreaterThan(0.95)
    }
  })

  it('stays in one piece on a very slow machine', () => {
    const { go, poser, bones } = rider(id, signature)
    for (const doing of [{}, { airborne: true, spins: 2 }, { bracing: true, airborne: true, spins: 2 }, { landed: 2, bankRoll: 0.5, speed: 40 }]) {
      go(doing, 1.5, 0.05)
      for (const value of Object.values(poser.pose)) expect(Math.abs(value)).toBeLessThan(5)
      for (const bone of Object.values(bones)) expect(bone.quaternion.toArray().every(Number.isFinite)).toBe(true)
    }
  })
})

describe('tricks', () => {
  it('are different for every rider, and grabs change from jump to jump', () => {
    expect(new Set(CHARACTERS.map(({ signature }) => signature)).size).toBe(CHARACTERS.length)
    const { go, poser } = rider('penguin', 'belly')
    const grabs = [1, 2, 3].map(() => {
      go({}, 0.3)
      go({ airborne: true, flips: 1 }, 0.3)
      return poser.grab
    })
    expect(grabs[0]).not.toBe(grabs[1])
    expect(grabs[2]).toBe(grabs[0])
  })

  it('are followed by a short cheer', () => {
    const { go, poser } = rider('penguin', 'belly')
    go({}, 1)
    const { outBack } = poser.pose
    go({ landed: 1 }, 0.4)
    expect(poser.pose.outBack).toBeGreaterThan(outBack + 0.4)
    go({ landed: 1 }, 2.5)
    expect(poser.cheering).toBe(0)
    expect(poser.pose.outBack).toBeLessThan(outBack + 0.3)
  })
})

describe('skinning', () => {
  it('cuts an arm loose where its side was stuck to the body, and nowhere else', () => {
    // A flat sheet across the belly, arm and all.
    const sheet = new THREE.PlaneGeometry(0.9, 0.9, 60, 60).rotateY(Math.PI / 2)
    const skinned = skinGeometry(sheet, RIGS.owl)
    const lost = sheet.index!.count - skinned.index!.count
    expect(lost).toBeGreaterThan(0)
    expect(lost / sheet.index!.count).toBeLessThan(0.05)
    expect(skinned.getAttribute('skinWeight').count).toBe(sheet.getAttribute('position').count)
  })
})
