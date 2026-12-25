import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { marchShadow } from './SnowShadowPass'

const SUN = new THREE.Vector3(
  0,
  Math.sin(THREE.MathUtils.degToRad(18)),
  Math.cos(THREE.MathUtils.degToRad(18)),
)

/** A 5 m wall standing between z = 20 and z = 22, sunward of the origin. */
const wall = (_x: number, z: number) => (z >= 20 && z <= 22 ? 5 : 0)

describe('heightfield sun shadows', () => {
  it('shades the ground just behind a wall', () => {
    expect(marchShadow(wall, 0, 10, SUN)).toBeLessThan(0.1)
  })

  it('lets the sun back in beyond the end of the shadow', () => {
    // At 18 degrees a 5 m wall throws a shadow 15.4 m long.
    expect(marchShadow(wall, 0, -5, SUN)).toBeGreaterThan(0.9)
  })

  it('leaves flat ground fully lit', () => {
    expect(marchShadow(() => 0, 0, 0, SUN)).toBe(1)
  })

  it('leaves a slope that still faces the sun fully lit', () => {
    expect(marchShadow((_x, z) => z * 0.15, 0, 0, SUN)).toBeGreaterThan(0.9)
  })
})
