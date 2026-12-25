import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { orientToSurface } from '../xr/surfaceOrientation'
import { BOARD_HALF, createBoardPose, stepBoardPose } from './boardPose'

const DT = 1 / 72

/** Slides the board along and returns how deep nose or tail ever cut in, and its pitch range. */
function slide(height: (x: number, z: number) => number, heading: number, speed: number, from: number, to: number) {
  const pose = createBoardPose()
  const quaternion = new THREE.Quaternion()
  const end = new THREE.Vector3()
  const dir = new THREE.Vector3(Math.sin(heading), 0, Math.cos(heading))
  let deepest = 0
  let highest = 0
  let noseDown = 0
  for (let d = from; d < to; d += speed * DT) {
    const x = dir.x * d
    const z = dir.z * d
    const y = height(x, z)
    stepBoardPose(pose, height, x, y, z, heading, true, 0, DT)
    if (d < from + 1) continue
    orientToSurface(heading, pose.normal, quaternion)
    for (const tip of [-BOARD_HALF, BOARD_HALF]) {
      end.set(0, 0, tip).applyQuaternion(quaternion).add(new THREE.Vector3(x, y + pose.lift, z))
      deepest = Math.max(deepest, height(end.x, end.z) - end.y)
    }
    highest = Math.max(highest, pose.lift)
    noseDown = Math.max(noseDown, Math.atan2(pose.normal.dot(dir), pose.normal.y))
  }
  return { deepest, highest, noseDown }
}

describe('the board on the snow', () => {
  it('never digs its nose or tail in, on any part of a ramp or dip', () => {
    const ramp = (_x: number, z: number) => Math.max(0, Math.min(6, (z - 10) * 0.7))
    const dips = (_x: number, z: number) => Math.sin(z * 0.6) * 0.6
    for (const height of [ramp, dips]) {
      const { deepest, highest } = slide(height, 0, 15, 0, 18)
      expect(deepest).toBeLessThan(0.05)
      expect(highest).toBeLessThan(0.7)
    }
  })

  it('lies flat on a slope whichever way it is ridden', () => {
    const hill = (x: number, z: number) => -z * 0.2 + x * 0.1
    for (const heading of [0, 1, Math.PI / 2, 2.5]) {
      const { deepest, highest } = slide(hill, heading, 12, 0, 12)
      expect(deepest).toBeLessThan(0.03)
      expect(highest).toBeLessThan(0.05)
    }
  })

  it('does not drop its nose over a lip', () => {
    const lip = (_x: number, z: number) => (z < 10 ? 0 : -6)
    expect(slide(lip, 0, 12, 0, 9.9).noseDown).toBeLessThan(0.05)
  })

  it('rides nose up in deep powder', () => {
    const pose = createBoardPose()
    for (let t = 0; t < 1; t += DT) stepBoardPose(pose, () => 0, 0, 0, 0, 0, true, 1, DT)
    expect(pose.normal.z).toBeLessThan(-0.08)
  })
})
