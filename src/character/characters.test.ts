import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { createGameWorld } from '../game/gameWorld'
import { createRider, placeRider, stepRider } from '../ride/riderMotion'
import { type Character, CHARACTERS } from './characters'

const DT = 1 / 72
const who = (id: string) => CHARACTERS.find((one) => one.id === id)!

/** Speed after some seconds on a level place that is all ice, or none. */
function cruise({ pace, glide }: Pick<Character, 'pace' | 'glide'>, ice: number, love = 0, seconds = 6): number {
  const rider = createRider()
  const flat = {
    getHeight: () => 0,
    getNormal: (_x: number, _z: number, out: THREE.Vector3) => out.set(0, 1, 0),
    getIce: () => ice, getWetness: () => 0, getPowder: () => 0,
  }
  for (let t = 0; t < seconds; t += DT) stepRider(rider, { turn: 0, forward: 1, boost: false, pace, glide, love }, flat, DT)
  return rider.velocity.length()
}

describe('the characters', () => {
  it('each do one thing nobody else does, except the penguin', () => {
    const perks = ['spring', 'pace', 'muscle', 'glide', 'finder'] as const
    const given = CHARACTERS.map((one) => perks.filter((perk) => one[perk]))
    expect(given[0]).toEqual([])
    expect(given.slice(1).map((own) => own.length)).toEqual([1, 1, 1, 1, 1])
    expect(new Set(given.flat()).size).toBe(5)
  })

  it('have all been made', () => {
    for (const { name, model } of CHARACTERS) expect(model, name).toMatch(/\.glb$/)
  })

  it('leave purple, teal and hot pink to the penguin', () => {
    const hsl = { h: 0, s: 0, l: 0 }
    for (const { name, board } of CHARACTERS.filter(({ id }) => id === 'seal' || id === 'owl')) {
      for (const color of board) {
        new THREE.Color(color).getHSL(hsl)
        const hue = hsl.h * 360
        expect(hsl.s > 0.3 && ((hue > 155 && hue < 188) || (hue > 255 && hue < 345)), `${name} ${color}`).toBe(false)
      }
    }
  })
})

describe('the seal', () => {
  const seal = who('seal')

  it('is the fastest of all on ice', () => {
    const best = Math.max(...CHARACTERS.filter((one) => one !== seal).map((one) => cruise(one, 1)))
    expect(cruise(seal, 1)).toBeGreaterThan(best * 1.1)
  })

  it('never outruns the speed at which a chasm could be leapt without crossing it on a power', () => {
    // jump.test.ts proves the chasm holds at 47.
    for (const one of CHARACTERS) for (const love of [0, 0.5, 1]) expect(cruise(one, 1, love), one.name).toBeLessThanOrEqual(47)
    expect(cruise(seal, 1, 1)).toBeGreaterThanOrEqual(cruise(who('fox'), 1, 1) - 0.1)
  })

  it('rides snow exactly like the penguin', () => {
    expect(cruise(seal, 0)).toBe(cruise(who('penguin'), 0))
    const place = (glide?: number) => {
      const { rider, surface } = createGameWorld()
      placeRider(rider, surface, 0, 10)
      for (let t = 0; t < 4; t += DT) stepRider(rider, { turn: 0.2, forward: 1, boost: true, glide }, surface, DT)
      return rider.position.toArray()
    }
    expect(place(seal.glide)).toEqual(place())
  })
})
