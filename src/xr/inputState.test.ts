import { describe, expect, it } from 'vitest'
import {
  takeJump,
  choosePower,
  createMovementKeyState,
  createPowerChoice,
  resetMovementKeys,
  sampleQuestInput,
  shouldEmitTelemetry,
  updateCastingKeys,
  updateMovementKey,
  type SurferTelemetry,
} from './inputState'

const button = (pressed = false) => ({ pressed })

const ALL = [true, true, true, true]

describe('desktop input state', () => {
  it('remembers a jump tapped between two frames, once, however long it is held', () => {
    const keys = createMovementKeyState()
    updateMovementKey(keys, 'j', true)
    updateMovementKey(keys, 'j', false)
    expect(takeJump(keys)).toBe(true)
    expect(takeJump(keys)).toBe(false)
    updateMovementKey(keys, 'j', true)
    expect(takeJump(keys)).toBe(true)
    // The keyboard repeats a key that is held.
    updateMovementKey(keys, 'j', true)
    expect(takeJump(keys)).toBe(false)
  })

  it('keeps casting active until every casting key is released', () => {
    const keys = new Set<string>()
    expect(updateCastingKeys(keys, 'ShiftLeft', true)).toBe(true)
    expect(updateCastingKeys(keys, 'KeyE', true)).toBe(true)
    expect(updateCastingKeys(keys, 'ShiftLeft', false)).toBe(true)
    expect(updateCastingKeys(keys, 'KeyE', false)).toBe(false)
    expect(updateCastingKeys(keys, 'KeyW', true)).toBe(false)
  })

  it('updates and resets movement keys', () => {
    const state = createMovementKeyState()
    updateMovementKey(state, 'w', true)
    updateMovementKey(state, 'ArrowLeft', true)
    updateMovementKey(state, ' ', true)
    expect(state).toMatchObject({ forward: true, left: true, boost: true })
    resetMovementKeys(state)
    expect(state).toEqual(createMovementKeyState())
  })
})

describe('Quest input mapping', () => {
  it('maps left trigger or grip to boost and right trigger to casting', () => {
    const left = { axes: [0, 0, 1, -0.75], buttons: [button(true), button(false)] }
    const right = { axes: [], buttons: [button(true)] }
    expect(sampleQuestInput(left, right)).toMatchObject({
      turn: -0.75,
      forward: 1,
      boost: true,
      casting: true,
    })

    right.buttons[0] = button(false)
    expect(sampleQuestInput(left, right).casting).toBe(false)
  })

  it('steers gently near the middle and keeps full pace while leaning into a turn', () => {
    const stick = (x: number, y: number) => sampleQuestInput({ axes: [0, 0, x, y], buttons: [] }, undefined)
    expect(stick(0.1, 0.1)).toMatchObject({ turn: 0, forward: 0 })
    expect(Math.abs(stick(0.3, 0).turn)).toBeLessThan(0.12)
    expect(stick(-0.3, 0).turn).toBeGreaterThan(0)
    expect(stick(0.7, -0.7).forward).toBe(1)
    expect(stick(0, -0.4).forward).toBeCloseTo(0.5, 1)
    expect(stick(0, 1).forward).toBe(-1)
  })

  it('picks a power at once by flicking the right stick', () => {
    const flick = (x: number, y: number) => choosePower(createPowerChoice(), { axes: [0, 0, x, y], buttons: [] }, 1, ALL)
    expect(flick(0, -0.9)).toBe(0)
    expect(flick(0.9, 0.2)).toBe(1)
    expect(flick(0.1, 0.8)).toBe(2)
    expect(flick(-0.8, 0)).toBe(3)
    // Resting, or barely touched, leaves the power alone.
    expect(flick(0.3, -0.3)).toBe(1)
  })

  it('steps on with B, once per press', () => {
    const choice = createPowerChoice()
    const press = (b: boolean, now: number, learned = ALL) =>
      choosePower(choice, { axes: [], buttons: [button(), button(), button(), button(), button(), button(b)] }, now, learned)
    expect(press(true, 0)).toBe(1)
    expect(press(true, 1)).toBe(1)
    expect(press(false, 1)).toBe(1)
    // Straight away again: no waiting between presses.
    expect(press(true, 3)).toBe(0)
    expect(choosePower(choice, undefined, 2, ALL)).toBe(2)
  })

  it('never lands on a power that is not learned yet', () => {
    const learned = [true, false, false, true]
    const flick = (x: number, y: number) => choosePower(createPowerChoice(), { axes: [0, 0, x, y], buttons: [] }, 0, learned)
    expect(flick(0.9, 0)).toBe(0)
    expect(flick(-0.9, 0)).toBe(3)
    const b = { axes: [], buttons: [button(), button(), button(), button(), button(), button(true)] }
    expect(choosePower(createPowerChoice(), b, 0, learned)).toBe(3)
    expect(choosePower(createPowerChoice(), b, 0, [true, false, false, false])).toBe(0)
  })

  it('jumps with A, and opens the menu with X or Y', () => {
    const pressing = (index: number) => ({ axes: [], buttons: Array.from({ length: 6 }, (_, i) => button(i === index)) })
    expect(sampleQuestInput(undefined, pressing(4)).jump).toBe(true)
    expect(sampleQuestInput(undefined, pressing(5)).jump).toBe(false)
    expect(sampleQuestInput(pressing(4), undefined).menu).toBe(true)
    expect(sampleQuestInput(pressing(5), undefined).menu).toBe(true)
    expect(sampleQuestInput(pressing(0), pressing(5)).menu).toBe(false)
  })
})

describe('telemetry emission', () => {
  const idle: SurferTelemetry = { speed: 4, carvingIntensity: 0.2, isCasting: false }

  it('emits immediately on casting edges and otherwise throttles updates', () => {
    expect(shouldEmitTelemetry(undefined, idle, 0, 0)).toBe(true)
    expect(shouldEmitTelemetry(idle, { ...idle, speed: 5 }, 50, 0)).toBe(false)
    expect(shouldEmitTelemetry(idle, { ...idle, isCasting: true }, 50, 0)).toBe(true)
    expect(shouldEmitTelemetry(idle, { ...idle, speed: 5 }, 100, 0)).toBe(true)
  })
})
