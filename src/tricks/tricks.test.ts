import { describe, expect, it } from 'vitest'
import { createRider } from '../ride/riderMotion'
import { createTricks, stepTricks } from './tricks'

const DT = 1 / 72
const TURN = Math.PI * 2

function jump() {
  const rider = createRider()
  const tricks = createTricks()
  const step = (seconds: number, buttons: { flip?: boolean; spin?: boolean } = {}) => {
    for (let t = 0; t < seconds - 1e-9; t += DT) {
      stepTricks(tricks, rider, Boolean(buttons.flip), Boolean(buttons.spin), DT)
      rider.event = 'none'
    }
  }
  const leave = () => Object.assign(rider, { grounded: false, event: 'launch' })
  const land = (buttons = {}) => {
    Object.assign(rider, { grounded: true, event: 'land' })
    step(DT, buttons)
    return { flips: tricks.landedFlips, spins: tricks.landedSpins }
  }
  return { rider, tricks, step, leave, land }
}

describe('tricks', () => {
  it('turns once for one tap in the air, and counts when landed', () => {
    const { tricks, step, leave, land } = jump()
    leave()
    step(DT, { flip: true })
    step(1.2)
    expect(tricks.flip).toBeCloseTo(TURN, 2)
    expect(tricks.spin).toBe(0)
    expect(land()).toEqual({ flips: 1, spins: 0 })
    step(DT)
    expect(tricks.landedFlips).toBe(0)
  })

  it('keeps going while the button is held', () => {
    const { step, leave, land } = jump()
    leave()
    step(1.4, { spin: true })
    expect(land().spins).toBe(2)
  })

  it('does nothing on the snow, or for a boost held since before the jump', () => {
    const { tricks, step, leave, land } = jump()
    step(0.5, { flip: true, spin: true })
    leave()
    step(1, { flip: true, spin: true })
    expect(tricks).toMatchObject({ flip: 0, spin: 0 })
    expect(land()).toEqual({ flips: 0, spins: 0 })
  })

  it('finishes a nearly complete turn, and undoes a hopeless one, soon after landing', () => {
    for (const [seconds, flips] of [[0.5, 1], [0.15, 0]]) {
      const { tricks, step, leave, land } = jump()
      leave()
      step(seconds, { flip: true })
      expect(land().flips).toBe(flips)
      step(0.5)
      expect(tricks.flip).toBe(0)
    }
  })

  it('can flip and spin at once', () => {
    const { step, leave, land } = jump()
    leave()
    step(DT, { flip: true, spin: true })
    step(0.8)
    expect(land()).toEqual({ flips: 1, spins: 1 })
  })

  it('is forgotten in a fall', () => {
    const { rider, tricks, step, leave } = jump()
    leave()
    step(0.3, { flip: true })
    rider.fallen = 0.9
    step(DT)
    expect(tricks).toMatchObject({ flip: 0, spin: 0, landedFlips: 0 })
  })
})
