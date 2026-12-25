import { describe, expect, it } from 'vitest'
import { courseDrift, courseHeight } from '../course/courseProfile'
import { RideableDeformationField } from './RideableDeformationField'
import { GROW_SECONDS, ShapeQueue } from './ShapeQueue'
import { createShape, evaluateShape, type SnowShape } from './snowShape'
import { WINDOW_STEP } from './snowWindow'
import * as THREE from 'three'

const CELL = 0.46875
const IDLE = {
  pos: new THREE.Vector3(999, 999, 1),
  depth: 0, berm: 0, ice: 0, wetness: 0, affectsRide: false, maxDepression: 1, maxBerm: 1,
}

/** Casts shapes into a window centred near `z`, and waits for them to finish. */
function cast(shapes: SnowShape[], z: number, seconds = 1, dt = 1 / 72): RideableDeformationField {
  const field = new RideableDeformationField()
  field.scrollTo(Math.round(z / WINDOW_STEP) * WINDOW_STEP)
  const queue = new ShapeQueue()
  for (const shape of shapes) queue.add(shape)
  for (let t = 0; t < seconds; t += dt) {
    queue.step(dt)
    field.update(dt, IDLE, 0.15, queue.active)
  }
  return field
}

describe('raise', () => {
  const ramp = createShape('raise', 0, 30, 0, 1)

  it('builds a ramp to full height at the lip', () => {
    const field = cast([ramp], 30)
    let tallest = 0
    for (let z = 30; z < 45; z += CELL) tallest = Math.max(tallest, field.getHeightOffset(0, z))
    expect(ramp.height).toBe(6)
    expect(tallest).toBeGreaterThan(5.6)
  })

  it('can be ridden up: the face never exceeds 45 degrees', () => {
    const field = cast([ramp], 30)
    let steepest = 0
    for (let z = 28; z < 30 + ramp.length - CELL; z += CELL) {
      steepest = Math.max(steepest, (field.getHeightOffset(0, z + CELL) - field.getHeightOffset(0, z)) / CELL)
    }
    expect(steepest).toBeLessThan(1)
    expect(steepest).toBeGreaterThan(0.5)
  })

  it('holds its shape instead of slumping away', () => {
    const fresh = cast([ramp], 30).getHeightOffset(0, 30 + ramp.length - 0.5)
    const later = cast([ramp], 30, 20).getHeightOffset(0, 30 + ramp.length - 0.5)
    expect(later).toBeGreaterThan(fresh * 0.9)
  })

  it('rises from the canyon floor, not from the top of the drift', () => {
    const field = cast([createShape('raise', 0, 146, 0, 1)], 150)
    const lip = 146 + ramp.length - 0.5
    expect(field.getHeight(0, lip) - (courseHeight(0, lip) - courseDrift(0, lip))).toBeLessThan(6.6)
  })
})

describe('push', () => {
  it('clears the wall down to the canyon floor', () => {
    const field = cast([createShape('push', 0, 143, 0, 1)], 150)
    for (let z = 144; z < 164; z += 1) {
      const floor = courseHeight(0, z) - courseDrift(0, z)
      expect(Math.abs(field.getHeight(0, z) - floor), `z = ${z}`).toBeLessThan(0.45)
    }
  })

  it('leaves the rest of the wall standing', () => {
    const field = cast([createShape('push', 0, 143, 0, 1)], 150)
    expect(field.getHeightOffset(8, 154)).toBeCloseTo(0, 1)
  })

  it('flattens a ramp that is in the way', () => {
    const field = cast([createShape('raise', 0, 30, 0, 1)], 30)
    const queue = new ShapeQueue()
    queue.add(createShape('push', 0, 28, 0, 1))
    for (let t = 0; t < 1; t += 1 / 72) {
      queue.step(1 / 72)
      field.update(1 / 72, IDLE, 0.15, queue.active)
    }
    expect(field.getHeightOffset(0, 39)).toBeLessThan(0.5)
  })
})

describe('carve and freeze', () => {
  it('cuts a channel with banks that stay', () => {
    const field = cast([createShape('carve', 0, 30, 0, 1)], 30, 20)
    expect(field.getHeightOffset(0, 32)).toBeLessThan(-1.5)
    const banks = [2.6, 2.8, 3, 3.2].map((x) => field.getHeightOffset(x, 32))
    expect(Math.max(...banks)).toBeGreaterThan(1.2)
  })

  it('can always be ridden out of at its far end', () => {
    const field = cast([createShape('carve', 0, 30, 0, 1)], 30, 5)
    for (let z = 32; z < 42; z += CELL) {
      const climb = (field.getHeightOffset(0, z + CELL) - field.getHeightOffset(0, z)) / CELL
      expect(climb, `z = ${z}`).toBeLessThan(0.8)
    }
  })

  it('stays open around a bend, whichever piece was cut first', () => {
    const pieces: SnowShape[] = []
    let x = 0
    let z = 20
    for (let i = 0; i < 9; i += 1) {
      const heading = Math.sin(i * 1.7) * 1.1
      pieces.push({ ...createShape('carve', x, z, heading, 1), length: 3.5 })
      x += Math.sin(heading) * 3.5
      z += Math.cos(heading) * 3.5
    }
    for (const order of [pieces, [...pieces].reverse()]) {
      const field = cast(order, 40, 3)
      for (const piece of pieces) {
        for (const u of [0.5, 1.75, 3]) {
          const height = field.getHeightOffset(
            piece.x + Math.sin(piece.heading) * u,
            piece.z + Math.cos(piece.heading) * u,
          )
          expect(height).toBeLessThan(-1.2)
        }
      }
    }
  })

  it('freezes a rideable strip without changing its height', () => {
    const field = cast([createShape('freeze', 0, 30, 0, 1)], 30)
    expect(field.getIce(0, 32)).toBeGreaterThan(0.9)
    expect(field.getIce(4, 32)).toBe(0)
    expect(field.getHeightOffset(0, 32)).toBeCloseTo(0, 5)
  })

  it('does not report packed snow as ice', () => {
    expect(cast([createShape('raise', 0, 30, 0, 1)], 30).getIce(0, 36)).toBe(0)
  })
})

describe('every shape', () => {
  it('is mostly there a tenth of a second after the cast', () => {
    const ramp = createShape('raise', 0, 30, 0, 1)
    expect(cast([ramp], 30, 0.1).getHeightOffset(0, 39.5)).toBeGreaterThan(cast([ramp], 30).getHeightOffset(0, 39.5) * 0.5)
  })

  it('can swell while it grows and after it has finished', () => {
    for (const wait of [0.05, 1]) {
      const field = new RideableDeformationField()
      const queue = new ShapeQueue()
      const live = queue.add(createShape('raise', 0, 30, 0, 0.6))
      const run = (seconds: number) => {
        for (let t = 0; t < seconds; t += 1 / 72) {
          queue.step(1 / 72)
          field.update(1 / 72, IDLE, 0.15, queue.active)
        }
      }
      run(wait)
      live.height = 6
      queue.refresh(live)
      run(1)
      expect(field.getHeightOffset(0, 35.5), `after ${wait} s`).toBeGreaterThan(4.5)
      expect(queue.busy).toBe(false)
    }
  })

  it('follows its heading', () => {
    const sideways = createShape('freeze', 0, 30, Math.PI / 2, 1)
    const sample = { raise: 0, dig: 0, clear: 0, fill: 0, ice: 0, packed: 0 }
    evaluateShape({ ...sideways, age: GROW_SECONDS }, 2, 30, 0, sample)
    expect(sample.ice).toBeGreaterThan(0.9)
    evaluateShape({ ...sideways, age: GROW_SECONDS }, 0, 33, 0, sample)
    expect(sample.ice).toBe(0)
  })

  it('ends up the same at 20 and at 72 frames a second', () => {
    for (const kind of ['raise', 'push', 'carve', 'freeze'] as const) {
      const slow = cast([createShape(kind, 0, 146, 0, 1)], 150, 1, 0.05)
      const fast = cast([createShape(kind, 0, 146, 0, 1)], 150, 1, 1 / 72)
      for (let z = 146; z < 166; z += 2) {
        expect(Math.abs(slow.getHeight(0, z) - fast.getHeight(0, z)), `${kind} ${z}`).toBeLessThan(0.05)
      }
    }
  })

  it('is finished, never dropped, when many are cast at once', () => {
    const many = Array.from({ length: 12 }, (_, i) => createShape('freeze', 0, i * 4, 0, 1))
    const field = cast(many, 25, 2)
    for (let i = 0; i < 12; i += 1) expect(field.getIce(0, i * 4 + 2), `segment ${i}`).toBeGreaterThan(0.9)
  })

  it('grows with the strength of the gesture', () => {
    expect(createShape('raise', 0, 0, 0, 0.4).height).toBeLessThan(createShape('raise', 0, 0, 0, 1).height * 0.6)
  })
})
