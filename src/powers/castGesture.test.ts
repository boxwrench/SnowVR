import { describe, expect, it } from 'vitest'
import { Group } from 'three'
import { cancelGesture, createGesture, isTracked, stepGesture, type GestureSample } from './castGesture'

const DT = 1 / 72

/** Moves the hand `distance` metres along an axis over `seconds`, then lets go. */
function sweep(kind: 'raise' | 'push', distance: number, seconds: number, after?: Partial<GestureSample>) {
  const state = createGesture()
  const fired: number[] = []
  const send = (sample: GestureSample) => {
    const result = stepGesture(state, sample, kind)
    if (result > 0) fired.push(result)
  }
  const frames = Math.round(seconds / DT)
  for (let i = 0; i <= frames; i += 1) {
    const moved = (distance * i) / Math.max(1, frames)
    send({ held: true, tracked: true, x: 0, y: kind === 'raise' ? moved : 0, z: kind === 'push' ? -moved : 0 })
  }
  send({ held: false, tracked: true, x: 0, y: 0, z: 0, ...after })
  send({ held: false, tracked: true, x: 0, y: 0, z: 0 })
  return fired
}

describe('cast gestures', () => {
  it('turns a big fast sweep into a big cast, exactly once', () => {
    const fired = sweep('raise', 0.52, 0.3)
    expect(fired).toHaveLength(1)
    expect(fired[0]).toBeGreaterThan(0.9)
    expect(sweep('push', 0.52, 0.3)[0]).toBeGreaterThan(0.9)
  })

  it('turns a small movement into a small cast', () => {
    const fired = sweep('raise', 0.15, 0.3)
    expect(fired).toHaveLength(1)
    expect(fired[0]).toBeLessThan(0.5)
  })

  it('gives a plain trigger pull a medium cast', () => {
    expect(sweep('raise', 0, 0.2)).toEqual([0.6])
  })

  it('cancels when tracking drops part way', () => {
    const state = createGesture()
    stepGesture(state, { held: true, tracked: true, x: 0, y: 0, z: 0 }, 'raise')
    stepGesture(state, { held: true, tracked: false, x: 0, y: 0, z: 0 }, 'raise')
    expect(stepGesture(state, { held: true, tracked: true, x: 0, y: 0.6, z: 0 }, 'raise')).toBe(0)
    expect(stepGesture(state, { held: false, tracked: true, x: 0, y: 0.6, z: 0 }, 'raise')).toBe(0)
  })

  it('cancels when the trigger and tracking go at the same moment', () => {
    const state = createGesture()
    stepGesture(state, { held: true, tracked: true, x: 0, y: 0, z: 0 }, 'raise')
    expect(stepGesture(state, { held: false, tracked: false, x: 0, y: 0, z: 0 }, 'raise')).toBe(0)
  })

  it('cancels when the hand jumps further than a hand can move', () => {
    const state = createGesture()
    stepGesture(state, { held: true, tracked: true, x: 0, y: 0, z: 0 }, 'raise')
    expect(stepGesture(state, { held: true, tracked: true, x: 0, y: 0.7, z: 0 }, 'raise')).toBe(0)
    expect(stepGesture(state, { held: false, tracked: true, x: 0, y: 0.7, z: 0 }, 'raise')).toBe(0)
  })

  it('does not cast because the power changed while the trigger was held', () => {
    const state = createGesture()
    const hand = { held: true, tracked: true, x: 0, y: 0, z: 0 }
    cancelGesture(state, true)
    expect(stepGesture(state, hand, 'raise')).toBe(0)
    expect(stepGesture(state, { ...hand, held: false }, 'raise')).toBe(0)
    // The next pull is a fresh one.
    stepGesture(state, hand, 'raise')
    expect(stepGesture(state, { ...hand, held: false }, 'raise')).toBe(0.6)
  })

  it('knows a connected controller without a pose is lost', () => {
    const space = Object.assign(new Group(), { transformReady: true })
    const hand = new Group()
    space.add(hand)
    expect(isTracked(hand)).toBe(true)
    space.transformReady = false
    expect(isTracked(hand)).toBe(false)
    expect(isTracked(undefined)).toBe(false)
  })
})
