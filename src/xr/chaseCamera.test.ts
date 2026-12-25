import { describe, expect, it } from 'vitest'
import { clearSightHeight, getXrChaseYaw } from './chaseCamera'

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
