import { describe, expect, it } from 'vitest'
import { REFERENCE_REFRESH_RATE, getReferenceFrameScale } from './simulationTiming'

describe('frame-independent simulation timing', () => {
  it('preserves the existing per-frame strength at 72 Hz', () => {
    expect(getReferenceFrameScale(1 / REFERENCE_REFRESH_RATE)).toBeCloseTo(1, 8)
  })

  it.each([72, 80, 90, 120])('applies equal stamp strength per second at %i Hz', (rate) => {
    expect(getReferenceFrameScale(1 / rate) * rate).toBeCloseTo(REFERENCE_REFRESH_RATE, 8)
  })
})
