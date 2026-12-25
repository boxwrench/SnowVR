import { describe, expect, it } from 'vitest'
import { clearSightHeight, createView, getXrChaseYaw, stepBlink, stepView } from './chaseCamera'

describe('XR chase camera orientation', () => {
  it('faces WebXR forward toward a rider travelling along positive Z', () => {
    expect(getXrChaseYaw(0)).toBe(Math.PI)
  })

  it('preserves the rider heading after applying the WebXR forward offset', () => {
    expect(getXrChaseYaw(Math.PI / 2)).toBe(Math.PI * 1.5)
  })
})

describe('line of sight to the rider', () => {
  const rider = { x: 0, y: 0, z: 0 }

  it('leaves the camera alone over open snow', () => {
    expect(clearSightHeight(rider, 0, 3.3, -6.5, () => 0)).toBe(3.3)
  })

  it('rises to look over a bank between the two', () => {
    const bank = (_x: number, z: number) => (z < -2 && z > -4 ? 2.5 : 0)
    const y = clearSightHeight(rider, 0, 3.3, -6.5, bank)
    expect(y).toBeGreaterThan(4)
    // Sight passes over the bank's near corner.
    expect(1 + (y - 1) * (3.25 / 6.5)).toBeGreaterThan(2.5)
  })

  it('never climbs without limit', () => {
    expect(clearSightHeight(rider, 0, 3.3, -6.5, () => 50)).toBeLessThanOrEqual(3.3 + 5)
  })
})

describe('the turning of the view in a headset', () => {
  const DT = 1 / 72
  /** Follows a heading for some seconds and reports how the view moved. */
  function follow(headingAt: (t: number) => number, seconds: number, view = createView()) {
    let fastest = 0
    let sharpest = 0
    for (let t = 0; t < seconds; t += DT) {
      const { yaw, rate } = view
      stepView(view, headingAt(t), DT)
      fastest = Math.max(fastest, Math.abs(view.yaw - yaw) / DT)
      sharpest = Math.max(sharpest, Math.abs(view.rate - rate) / DT)
    }
    return { view, fastest, sharpest }
  }

  it('is never fast or sudden, however hard the rider spins', () => {
    const { fastest, sharpest } = follow((t) => 3 * t, 4)
    expect(fastest).toBeLessThanOrEqual((75 * Math.PI) / 180)
    expect(sharpest).toBeLessThan(5.5)
  })

  it('stays almost still while the rider weaves', () => {
    const { fastest } = follow((t) => 0.09 * Math.sin(t * 4), 6)
    expect(fastest).toBeLessThan((5 * Math.PI) / 180)
  })

  it('keeps up with an ordinary turn, so left stays left', () => {
    const { view } = follow((t) => Math.min(t, 1.2), 1.4)
    expect(Math.abs(view.yaw - 1.2)).toBeLessThan(0.4)
  })

  it('still comes round behind a real turn', () => {
    const { view } = follow(() => 1.2, 4)
    expect(Math.abs(view.yaw - 1.2)).toBeLessThan(0.2)
    expect(Math.abs(follow(() => 1.2, 6, view).view.yaw - 1.2)).toBeLessThan(0.03)
  })

  it('takes the short way round', () => {
    const view = createView()
    view.yaw = 3
    follow(() => -3, 2, view)
    expect(view.yaw).toBeGreaterThan(3)
  })
})

describe('the blink that hides a jump of the view', () => {
  it('is closed when a fallen rider is moved, and open soon after', () => {
    let opacity = 0
    for (let fallen = 0.9; fallen > 0; fallen -= 1 / 72) {
      if (fallen > 0.4) expect(opacity).toBe(0)
      opacity = stepBlink(opacity, fallen, 1 / 72)
    }
    expect(opacity).toBeGreaterThan(0.9)
    for (let t = 0; t < 0.5; t += 1 / 72) opacity = stepBlink(opacity, 0, 1 / 72)
    expect(opacity).toBe(0)
  })
})
