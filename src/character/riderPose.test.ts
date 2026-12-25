import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { orientToSurface } from '../xr/surfaceOrientation'
import { uprightPitch } from './riderPose'

/** Degrees the body leans forward of vertical on ground falling by `slope` per metre. */
function leanOn(slope: number, heading = 0): number {
  const forward = new THREE.Vector3(Math.sin(heading), 0, Math.cos(heading))
  const normal = forward.clone().multiplyScalar(slope).setY(1).normalize()
  const board = orientToSurface(heading, normal, new THREE.Quaternion())
  const body = new THREE.Vector3(0, 1, 0)
    .applyAxisAngle(new THREE.Vector3(1, 0, 0), uprightPitch(normal, heading))
    .applyQuaternion(board)
  return (Math.atan2(body.dot(forward), body.y) * 180) / Math.PI
}

describe('the rider\'s lean', () => {
  it('is much less than the slope, both down and up', () => {
    expect(leanOn(0)).toBeCloseTo(0)
    for (const slope of [0.12, 0.6, -0.6]) {
      const steepness = (Math.atan(slope) * 180) / Math.PI
      expect(Math.abs(leanOn(slope))).toBeLessThan(Math.abs(steepness) * 0.45)
      expect(Math.sign(leanOn(slope))).toBe(Math.sign(slope))
    }
  })

  it('never tips the body far, even over a sheer edge', () => {
    expect(Math.abs(leanOn(5))).toBeLessThan(13)
  })

  it('works in any direction of travel', () => {
    expect(leanOn(0.6, 2)).toBeCloseTo(leanOn(0.6), 3)
  })
})
