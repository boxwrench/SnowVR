import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { canyonHalfWidth, courseHeight, gullyCentre } from '../course/courseProfile'
import { COURSES } from '../course/courses'
import { airAt, createAir } from './zoneAir'
import { createSceneryGeometry, SCENERY_KINDS } from './sceneryGeometry'
import { createLayout, SCENERY, solidsOf } from './sceneryLayout'
import { createAnimalGeometry } from './animalGeometry'
import { ANIMAL_KINDS, createAnimals, stepAnimals } from './herd'

const triangles = (geometry: THREE.BufferGeometry) =>
  (geometry.index?.count ?? geometry.attributes.position.count) / 3

describe('scenery', () => {
  it('leaves the riding line clear', () => {
    for (const item of SCENERY) {
      for (const { x, z, radius } of solidsOf(item)) {
        const clear = Math.abs(x - gullyCentre(z)) - radius
        expect(clear, `${item.kind} at ${x}, ${z}`).toBeGreaterThanOrEqual(7)
        if (z > 146 && z < 298) expect(clear).toBeGreaterThanOrEqual(canyonHalfWidth(z) + 2.9)
      }
    }
  })

  it('is the same on every visit', () => {
    expect(createLayout()).toEqual(SCENERY)
  })

  it('fills the mountain without overloading a headset', () => {
    const count = (kind: string) => SCENERY.filter((item) => item.kind === kind).length
    expect(count('pine')).toBeGreaterThanOrEqual(150)
    expect(count('arch')).toBeGreaterThanOrEqual(5)
    expect(count('igloo')).toBe(7)
    let total = 0
    for (const kind of SCENERY_KINDS) total += count(kind) * triangles(createSceneryGeometry(kind))
    expect(total).toBeLessThan(120000)
    // One draw call for each kind that stands on a course.
    for (const course of Object.values(COURSES)) {
      expect(new Set(createLayout(course).map(({ kind }) => kind)).size, course.id).toBeLessThanOrEqual(8)
    }
  })
})

describe('the air', () => {
  it('changes too gradually to notice', () => {
    const near = createAir()
    const far = createAir()
    for (let z = -60; z < 540; z += 1) {
      airAt(z, near)
      airAt(z + 1, far)
      for (const key of ['horizon', 'zenith', 'shade'] as const) {
        for (const channel of ['r', 'g', 'b'] as const) {
          expect(Math.abs(near[key][channel] - far[key][channel])).toBeLessThan(0.02)
        }
      }
    }
  })

  it('gives each place its own colour', () => {
    const colours = [20, 230, 335, 450].map((z) => airAt(z, createAir()).horizon.getHexString())
    expect(new Set(colours).size).toBe(4)
  })
})

describe('animals', () => {
  const far = new THREE.Vector3(0, 0, -500)

  it('are the promised crowd, cheap enough to draw', () => {
    const animals = createAnimals(courseHeight)
    const count = (kind: string) => animals.filter((animal) => animal.kind === kind).length
    expect(ANIMAL_KINDS.map(count)).toEqual([5, 6, 4, 5, 1])
    let total = 0
    for (const kind of ANIMAL_KINDS) total += count(kind) * triangles(createAnimalGeometry(kind))
    expect(total).toBeLessThan(25000)
  })

  it('never come near the riding line, however the rider chases them', () => {
    const animals = createAnimals(courseHeight)
    const rider = new THREE.Vector3()
    for (let t = 0; t < 60; t += 1 / 30) {
      const z = t * 9
      rider.set(gullyCentre(z) + Math.sin(t) * 12, courseHeight(0, z), z)
      stepAnimals(animals, rider, 1 / 30, courseHeight)
      for (const { kind, position } of animals) {
        const across = Math.abs(position.x - gullyCentre(position.z))
        const above = position.y - courseHeight(gullyCentre(position.z), position.z)
        expect(Math.hypot(across, kind === 'eagle' ? above : 0), kind).toBeGreaterThan(6)
      }
    }
  })

  it('hares bolt when the rider comes close, and settle afterwards', () => {
    const animals = createAnimals(courseHeight)
    const hare = animals.find(({ kind }) => kind === 'hare')!
    const home = hare.position.clone()
    stepAnimals(animals, far, 0.5, courseHeight)
    expect(hare.position.distanceTo(home)).toBeLessThan(0.01)
    const rider = home.clone().setX(0)
    for (let t = 0; t < 1; t += 1 / 60) stepAnimals(animals, rider, 1 / 60, courseHeight)
    expect(hare.mood).toBe('flee')
    expect(Math.abs(hare.position.x)).toBeGreaterThan(Math.abs(home.x) + 2)
    for (let t = 0; t < 5; t += 1 / 60) stepAnimals(animals, far, 1 / 60, courseHeight)
    expect(hare.mood).toBe('idle')
  })

  it('start each run in the same places', () => {
    expect(createAnimals(courseHeight).map(({ position }) => position.toArray()))
      .toEqual(createAnimals(courseHeight).map(({ position }) => position.toArray()))
  })
})
