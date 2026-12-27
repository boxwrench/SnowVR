import { describe, expect, it } from 'vitest'
import { createView, stepView } from './chaseCamera'
import { COMFORTS, type ComfortId, isComfort, loadComfort, saveComfort, stepComfortView } from './comfort'

const DT = 1 / 72

/** Follows a heading for some seconds. Every jump is noted with how white the frame before it was. */
function follow(comfort: ComfortId, headingAt: (t: number) => number, seconds: number, view = createView(), playing = true) {
  const jumps: { t: number; veil: number }[] = []
  let fastest = 0
  for (let t = 0; t < seconds; t += DT) {
    const { yaw, veil } = view
    if (stepComfortView(view, headingAt(t), playing, comfort, DT)) jumps.push({ t, veil })
    else fastest = Math.max(fastest, Math.abs(view.yaw - yaw) / DT)
  }
  return { view, jumps, fastest }
}
const off = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))
/** Right round, as fast as a rider can turn. */
const about = (t: number) => Math.min(t * 3, Math.PI)

describe('smooth', () => {
  it('turns exactly as the view always has', () => {
    const plain = createView()
    const { view, jumps } = follow('smooth', about, 2)
    for (let t = 0; t < 2; t += DT) stepView(plain, about(t), DT)
    expect(view.yaw).toBe(plain.yaw)
    expect(view.veil).toBe(0)
    expect(jumps).toEqual([])
  })
})

describe('blink', () => {
  it('comes round behind a rider who turns right round, in one blink', () => {
    const { view, jumps, fastest } = follow('blink', about, 3)
    expect(jumps).toHaveLength(1)
    expect(jumps[0].t).toBeLessThan(2)
    expect(off(view.yaw, Math.PI)).toBeLessThan(0.05)
    expect(view.veil).toBe(0)
    expect(fastest).toBeLessThan(0.15)
  })

  it('only ever jumps behind a fully white view', () => {
    const { jumps } = follow('blink', (t) => t * 3, 20)
    expect(jumps.length).toBeGreaterThan(0)
    for (const { veil } of jumps) expect(veil).toBe(1)
  })

  it('never flickers, however long the rider spins', () => {
    const { jumps } = follow('blink', (t) => t * 3, 30)
    for (const [i, { t }] of jumps.slice(1).entries()) expect(t - jumps[i].t).toBeGreaterThan(0.99)
  })

  it('leaves weaving down the run alone', () => {
    const { jumps } = follow('blink', (t) => 0.8 * Math.sin(t * 2.5), 15)
    expect(jumps).toEqual([])
  })

  it('takes a lasting bend with one blink, and drifts out a slight one', () => {
    expect(follow('blink', () => 0.9, 3).jumps).toHaveLength(1)
    const slight = follow('blink', () => 0.4, 8)
    expect(slight.jumps).toEqual([])
    expect(off(slight.view.yaw, 0.4)).toBeLessThan(0.1)
  })
})

describe('steady', () => {
  it('never turns, whichever way the rider goes', () => {
    const { view, jumps } = follow('steady', (t) => t * 3, 10)
    expect(view.yaw).toBe(0)
    expect(jumps).toEqual([])
  })

  it('faces down the mountain again behind a blink, when chosen halfway round', () => {
    const view = { ...createView(), yaw: 2, rate: 1 }
    const { jumps } = follow('steady', () => 2, 2, view)
    expect(jumps).toHaveLength(1)
    expect(view.yaw).toBe(0)
    expect(view.rate).toBe(0)
  })
})

it('does not move the view, or the menu in front of it, while a menu is open', () => {
  for (const comfort of ['blink', 'steady'] as const) {
    const view = { ...createView(), yaw: 2 }
    expect(follow(comfort, () => 0, 3, view, false).jumps).toEqual([])
    expect(view.yaw).toBe(2)
  }
})

describe('the choice', () => {
  const box = () => {
    const kept = new Map<string, string>()
    return { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) }
  }

  it('is remembered', () => {
    const storage = box()
    expect(loadComfort(storage)).toBe('smooth')
    for (const { id } of COMFORTS) {
      saveComfort(id, storage)
      expect(loadComfort(storage)).toBe(id)
    }
  })

  it('ignores what it does not know', () => {
    expect(loadComfort({ getItem: () => 'wobbly' })).toBe('smooth')
    expect(isComfort(null)).toBe(false)
  })
})
