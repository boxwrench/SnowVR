import { describe, expect, it } from 'vitest'
import { createGesture, stepGesture, type GestureSample } from './castGesture'
import { DesktopHand } from './desktopHand'

const sample: GestureSample = { held: false, tracked: true, x: 0, y: 0, z: 0 }

/** Runs frames until the hand has caught up, and returns whatever fired. */
function frames(hand: DesktopHand, state: ReturnType<typeof createGesture>, kind: 'raise' | 'push', count: number) {
  const fired: number[] = []
  for (let i = 0; i < count; i += 1) {
    hand.sample(kind, sample)
    const strength = stepGesture(state, sample, kind)
    if (strength > 0) fired.push(strength)
  }
  return fired
}

describe('desktop hand', () => {
  it.each(['raise', 'push'] as const)('reaches full strength with %s after a 180 pixel drag', (kind) => {
    const hand = new DesktopHand()
    const state = createGesture()
    hand.press(400)
    frames(hand, state, kind, 1)
    hand.drag(220)
    expect(frames(hand, state, kind, 5).pop()).toBe(1)
  })

  it('does not mistake a fast flick for lost tracking', () => {
    const hand = new DesktopHand()
    const state = createGesture()
    hand.press(600)
    frames(hand, state, 'raise', 1)
    hand.drag(100)
    expect(frames(hand, state, 'raise', 6).pop()).toBe(1)
  })

  it('measures from the press even if the drag is over before the next frame', () => {
    const hand = new DesktopHand()
    const state = createGesture()
    hand.press(400)
    hand.drag(215)
    expect(frames(hand, state, 'raise', 5).pop()).toBe(1)
  })

  it('notices a key tapped between two frames', () => {
    const hand = new DesktopHand()
    const state = createGesture()
    hand.press()
    hand.release()
    expect(frames(hand, state, 'raise', 3)).toEqual([0.6])
  })

  it('casts nothing more when focus is lost', () => {
    const hand = new DesktopHand()
    const state = createGesture()
    hand.press(400)
    frames(hand, state, 'raise', 2)
    hand.cancel()
    expect(frames(hand, state, 'raise', 4)).toEqual([])
    hand.press()
    hand.release()
    expect(frames(hand, state, 'raise', 3)).toEqual([0.6])
  })
})
