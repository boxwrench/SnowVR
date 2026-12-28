import { afterEach, describe, expect, it } from 'vitest'
import { chooseSnow, EFFECTS, flipSnow, getSnowLab, LAB_UNIFORMS, readSnow, recordCost, resetSnowLab } from './snowLab'

const lit = () => EFFECTS.filter(({ id }) => LAB_UNIFORMS[id].value === 1).map(({ id }) => id)

afterEach(resetSnowLab)

describe('the snow lab', () => {
  it('leaves the snow as it was until something is chosen', () => {
    expect(lit()).toEqual([])
    flipSnow()
    expect(lit()).toEqual([])
    expect(getSnowLab().showing).toBe(false)
  })

  it('tries each effect alone, or any of them together', () => {
    chooseSnow('powder')
    expect(lit()).toEqual(['powder'])
    chooseSnow('glow')
    expect(lit()).toEqual(['powder', 'glow'])
    chooseSnow('powder')
    expect(lit()).toEqual(['glow'])
    chooseSnow('all')
    expect(lit()).toEqual(EFFECTS.map(({ id }) => id))
    chooseSnow('none')
    expect(lit()).toEqual([])
  })

  it('flips to the old snow and back without forgetting the mix', () => {
    chooseSnow('glints')
    flipSnow()
    expect(lit()).toEqual([])
    expect(getSnowLab().chosen).toEqual(['glints'])
    flipSnow()
    expect(lit()).toEqual(['glints'])
  })

  it('shows the new mix when one is chosen while the old snow is up', () => {
    chooseSnow('glints')
    flipSnow()
    chooseSnow('drift')
    expect(lit()).toEqual(['glints', 'drift'])
  })

  it('reads a mix from the address, ignoring words it does not know', () => {
    expect(readSnow('glow,powder,lava')).toEqual(['powder', 'glow'])
    expect(readSnow('all')).toEqual(EFFECTS.map(({ id }) => id))
    expect(readSnow(null)).toEqual([])
  })

  it('keeps what each side costs apart, and skips the moment of the flip', () => {
    chooseSnow('powder')
    recordCost(99, 99)
    recordCost(14, 6)
    recordCost(16, 8)
    flipSnow()
    recordCost(99, 99)
    recordCost(13, null)
    const { before, after } = getSnowLab().cost
    expect(after).toEqual({ frame: 15, gpu: 7, reports: 2 })
    expect(before).toEqual({ frame: 13, gpu: null, reports: 1 })
  })

  it('starts measuring the new side again when the mix changes', () => {
    chooseSnow('powder')
    recordCost(1, 1)
    recordCost(14, 6)
    chooseSnow('glow')
    expect(getSnowLab().cost.after.reports).toBe(0)
  })
})
