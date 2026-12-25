import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { getSprayRate, SprayPool } from './sprayPool'

const ORIGIN = new THREE.Vector3(0, 1, 0)
const UP = new THREE.Vector3(1, 4, 0)
const DEEP = () => -100
const steady = () => 0.5
const living = (pool: SprayPool) => pool.life.filter((life) => life > 0).length

describe('spray rate', () => {
  it('is silent at rest', () => {
    expect(getSprayRate(0, 0)).toBe(0)
  })

  it('grows with speed and with how hard the board is turned', () => {
    expect(getSprayRate(20, 0.2)).toBeGreaterThan(getSprayRate(10, 0.2))
    expect(getSprayRate(20, 0.4)).toBeGreaterThan(getSprayRate(20, 0.1))
  })

  it('treats left and right turns alike', () => {
    expect(getSprayRate(15, -0.3)).toBe(getSprayRate(15, 0.3))
  })
})

describe('spray pool', () => {
  it('reuses the oldest particles when full', () => {
    const pool = new SprayPool(10, steady)
    pool.emit(10, ORIGIN, UP, 0)
    pool.emit(4, new THREE.Vector3(50, 1, 0), UP, 0)
    expect(living(pool)).toBe(10)
    expect(pool.positions[0]).toBe(50)
    expect(pool.positions[4 * 3]).toBe(0)
  })

  it('accepts a burst larger than the pool', () => {
    const pool = new SprayPool(10, steady)
    pool.emit(35, ORIGIN, UP, 1)
    expect(living(pool)).toBe(10)
  })

  it('ends particles that reach the snow', () => {
    const pool = new SprayPool(5, steady)
    pool.emit(5, ORIGIN, new THREE.Vector3(0, -20, 0), 0)
    pool.step(0.1, () => 0)
    expect(living(pool)).toBe(0)
  })

  it('flies the same path at any frame rate', () => {
    const slow = new SprayPool(1, steady)
    const fast = new SprayPool(1, steady)
    slow.emit(1, ORIGIN, UP, 0)
    fast.emit(1, ORIGIN, UP, 0)
    slow.step(0.05, DEEP)
    for (let i = 0; i < 5; i += 1) fast.step(0.01, DEEP)
    for (let axis = 0; axis < 3; axis += 1) {
      expect(Math.abs(slow.positions[axis] - fast.positions[axis])).toBeLessThan(0.05)
    }
    expect(slow.positions[0]).toBeGreaterThan(0)
  })

  it('empties at once, so spray never streaks across a loop of the run', () => {
    const pool = new SprayPool(5, steady)
    pool.emit(5, ORIGIN, UP, 0)
    pool.clear()
    expect(living(pool)).toBe(0)
  })
})
