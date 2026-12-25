import { describe, expect, it } from 'vitest'
import { Group } from 'three'
import { cancelGesture, createGesture, isTracked, PLAIN_PULL, stepGesture } from './castGesture'

const DT = 1 / 72

/** Moves the hand `distance` metres along an axis over `seconds`, then lets go. */
function sweep(kind: 'raise' | 'push', distance: number, seconds: number) {
  const state = createGesture()
  const answers: number[] = []
  const frames = Math.round(seconds / DT)
  for (let i = 0; i <= frames; i += 1) {
    const moved = (distance * i) / Math.max(1, frames)
    answers.push(stepGesture(state, {
      held: true, tracked: true, x: 0, y: kind === 'raise' ? moved : 0, z: kind === 'push' ? -moved : 0,
    }, kind))
  }
  answers.push(stepGesture(state, { held: false, tracked: true, x: 0, y: 0, z: 0 }, kind))
  return answers
}

describe('cast gestures', () => {
  const still = { held: true, tracked: true, x: 0, y: 0, z: 0 }

  it.each(['raise', 'push'] as const)('%s answers on the very frame the trigger is pulled', (kind) => {
    expect(stepGesture(createGesture(), still, kind)).toBe(PLAIN_PULL)
  })

  it('keeps growing with the hand, up to full strength', () => {
    const answers = sweep('raise', 0.4, 0.3)
    const grown = answers.filter((strength) => strength > 0)
    expect(grown.length).toBeGreaterThan(8)
    grown.slice(1).forEach((strength, i) => expect(strength).toBeGreaterThan(grown[i]))
    expect(grown[grown.length - 1]).toBe(1)
  })

  it('says nothing more when the hand is still, sinks or lets go', () => {
    expect(sweep('raise', 0, 0.2).filter((s) => s > 0)).toEqual([PLAIN_PULL])
    expect(sweep('raise', -0.3, 0.2).filter((s) => s > 0)).toEqual([PLAIN_PULL])
  })

  it('casts once per pull', () => {
    const state = createGesture()
    const pull = () => [stepGesture(state, still, 'push'), stepGesture(state, { ...still, held: false }, 'push')]
    expect([...pull(), ...pull()]).toEqual([PLAIN_PULL, 0, PLAIN_PULL, 0])
  })

  it('never casts for a hand that is out of sight', () => {
    const state = createGesture()
    expect(stepGesture(state, { ...still, tracked: false }, 'raise')).toBe(0)
    // Coming back into view with the trigger still down is not a new pull.
    expect(stepGesture(state, still, 'raise')).toBe(0)
  })

  it('stops growing when tracking drops or jumps', () => {
    for (const lost of [{ ...still, tracked: false }, { ...still, y: 0.7 }]) {
      const state = createGesture()
      stepGesture(state, still, 'raise')
      expect(stepGesture(state, lost, 'raise')).toBe(0)
      expect(stepGesture(state, { ...still, y: 0.7 }, 'raise')).toBe(0)
    }
  })

  it('does not cast because the power changed while the trigger was held', () => {
    const state = createGesture()
    cancelGesture(state, true)
    expect(stepGesture(state, still, 'raise')).toBe(0)
    expect(stepGesture(state, { ...still, held: false }, 'raise')).toBe(0)
    expect(stepGesture(state, still, 'raise')).toBe(PLAIN_PULL)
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
