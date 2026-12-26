import { describe, expect, it } from 'vitest'
import { gullyCentre } from '../course/courseProfile'
import { MOUNTAIN } from '../course/courses'
import { createRider } from '../ride/riderMotion'
import { createQuests } from './quests'
import { createPointer, stepPointer } from './tapePointer'

const DT = 1 / 72
const { tape } = MOUNTAIN
const tapeX = gullyCentre(tape.z) + tape.x

function game(finder = true) {
  const quests = createQuests()
  const rider = createRider()
  const pointer = createPointer()
  const step = (seconds: number, playing = true) => {
    for (let t = 0; t < seconds; t += DT) stepPointer(pointer, rider, quests, finder && playing, DT)
  }
  /** Radians between where it points and where the tape is. */
  const error = () => {
    const wanted = Math.atan2(tapeX - rider.position.x, tape.z - rider.position.z)
    return Math.abs(Math.atan2(Math.sin(wanted - pointer.yaw), Math.cos(wanted - pointer.yaw)))
  }
  return { quests, rider, pointer, step, error }
}

describe('the pointer to the tape', () => {
  it('points at the tape from anywhere, ahead or already passed', () => {
    const { rider, pointer, step, error } = game()
    for (const [x, z] of [[0, 0], [0, tape.z - 5], [40, tape.z], [0, tape.z + 60], [-20, tape.z + 30]]) {
      rider.position.set(x, 0, z)
      step(2)
      expect(error(), `from ${x}, ${z}`).toBeLessThan(0.03)
      expect(pointer.size).toBeGreaterThan(0.95)
    }
  })

  it('turns smoothly, the short way round', () => {
    const { rider, pointer, step } = game()
    // Either side of straight uphill, where the angle wraps.
    rider.position.set(tapeX - 5, 0, tape.z + 60)
    step(2)
    let last = pointer.yaw
    let turned = 0
    rider.position.x = tapeX + 5
    for (let t = 0; t < 1.5; t += DT) {
      step(DT / 2)
      const change = Math.abs(Math.atan2(Math.sin(pointer.yaw - last), Math.cos(pointer.yaw - last)))
      expect(change).toBeLessThan(0.1)
      turned += change
      last = pointer.yaw
    }
    expect(turned).toBeLessThan(0.3)
  })

  it('grows excited when the tape is close', () => {
    const { rider, pointer, step } = game()
    step(1)
    expect(pointer.near).toBe(0)
    rider.position.set(tapeX - 6, 0, tape.z)
    step(1)
    expect(pointer.near).toBeGreaterThan(0.5)
  })

  it('goes away once the tape is found, and comes back for the next run', () => {
    const { quests, pointer, step } = game()
    step(1)
    quests.earned.add('tape')
    step(1)
    expect(pointer.size).toBeLessThan(0.01)
    quests.earned.clear()
    step(1)
    expect(pointer.size).toBeGreaterThan(0.95)
  })

  it('is only for whoever can find tapes, and not behind the menu or after a fall', () => {
    const others = game(false)
    others.step(1)
    expect(others.pointer.size).toBe(0)
    const { rider, pointer, step } = game()
    step(1)
    step(1, false)
    expect(pointer.size).toBeLessThan(0.01)
    step(1)
    rider.fallen = 0.5
    step(1)
    expect(pointer.size).toBeLessThan(0.01)
  })
})
