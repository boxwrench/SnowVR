import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { createShape, GROW_SECONDS } from '../snow/snowShape'
import { ChunkPool, throwFrom } from './castImpact'

describe('snow thrown by a cast', () => {
  const origin = new THREE.Vector3()
  const velocity = new THREE.Vector3()
  const throwMany = (check: () => void, shape: ReturnType<typeof createShape>) => {
    let seed = 0.37
    const random = () => (seed = (seed * 9301 + 0.49297) % 1)
    for (let i = 0; i < 100; i += 1) {
      throwFrom(shape, random, origin, velocity)
      check()
    }
  }

  it('flies outward from the sides of a rising ramp', () => {
    throwMany(() => {
      expect(Math.sign(velocity.x)).toBe(Math.sign(origin.x))
      expect(Math.abs(origin.x)).toBeGreaterThan(2)
      expect(velocity.y).toBeGreaterThan(1)
    }, { ...createShape('raise', 0, 10, 0, 1), age: GROW_SECONDS / 2 })
  })

  it('is driven ahead of a shockwave as it sweeps forward', () => {
    let early = 0
    let late = 0
    throwMany(() => { early = Math.max(early, origin.z); expect(velocity.z).toBeGreaterThan(4) },
      { ...createShape('push', 0, 10, 0, 1), age: GROW_SECONDS * 0.1 })
    throwMany(() => { late = Math.max(late, origin.z) }, { ...createShape('push', 0, 10, 0, 1), age: GROW_SECONDS * 0.9 })
    expect(late).toBeGreaterThan(early + 10)
  })

  it('turns with the shape', () => {
    throwMany(() => expect(velocity.x).toBeGreaterThan(4), { ...createShape('push', 0, 0, Math.PI / 2, 1), age: GROW_SECONDS / 2 })
  })
})

describe('chunks', () => {
  it('land, sink out of sight and free their place', () => {
    const pool = new ChunkPool(4, () => 0.5)
    pool.emit(new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 4, 0))
    let highest = 0
    for (let t = 0; t < 4; t += 1 / 72) {
      pool.step(1 / 72, () => 0)
      highest = Math.max(highest, pool.chunks[0].position.y)
    }
    expect(highest).toBeGreaterThan(1.4)
    expect(pool.chunks[0].size).toBe(0)
  })
})
