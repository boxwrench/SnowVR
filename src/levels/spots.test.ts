import { describe, expect, it } from 'vitest'
import { CHARACTERS } from '../character/characters'
import { bakeNow, commitCourse } from '../course/courseMap'
import { chasmDepth, COURSE, courseDrift, gullyCentre } from '../course/courseProfile'
import { COURSES } from '../course/courses'
import { createGameWorld } from '../game/gameWorld'
import { createRider, placeRider, stepRider } from '../ride/riderMotion'
import { LEVELS } from './levels'
import { isOpen, isUnlocked, learnedPowers } from './progress'
import { everything, placeOf, SPOTS } from './spots'

describe('playtest mode', () => {
  it('has everything open, for everybody', () => {
    const progress = everything()
    for (const level of LEVELS) {
      expect(isOpen(progress, level), level.name).toBe(true)
      expect(learnedPowers(progress, level.id), level.name).toHaveLength(4)
    }
    for (const character of CHARACTERS) expect(isUnlocked(progress, character), character.name).toBe(true)
  })

  it('begins every level at its start and ends it at the village', () => {
    for (const { id } of LEVELS) {
      const spots = SPOTS[id]
      expect(spots[0].z).toBe(0)
      expect(spots[spots.length - 1].z).toBeLessThan(COURSES[id].finishZ)
      expect(spots.length).toBeLessThanOrEqual(8)
      expect(new Set(spots.map(({ name }) => name)).size).toBe(spots.length)
    }
  })

  it('leaves out no wall, gap, jump, winding stretch or deep snow', () => {
    for (const { id } of LEVELS) {
      const { walls, chasms, gullies, powders, kickers, tape } = COURSES[id]
      const features = [...[...walls, ...chasms, ...gullies, ...powders].map(([from]) => from), ...kickers.map(({ z }) => z), tape.z]
      for (const z of features) {
        expect(SPOTS[id].some((spot) => z - spot.z > 4 && z - spot.z < 80), `${id}: ${z}`).toBe(true)
      }
    }
  })

  it('stands on open snow, with room to ride off', () => {
    for (const { id } of LEVELS) {
      commitCourse(bakeNow(COURSES[id]))
      const { surface } = createGameWorld()
      for (const spot of SPOTS[id]) {
        const where = `${id}: ${spot.name}`
        const { x, z } = placeOf(spot)
        expect(chasmDepth(x, z), where).toBe(0)
        expect(courseDrift(x, z), where).toBe(0)
        if (spot.x === undefined) expect(x, where).toBe(gullyCentre(z, COURSE))
        const rider = createRider()
        placeRider(rider, surface, x, z)
        for (let t = 0; t < 1.5; t += 1 / 72) stepRider(rider, { turn: 0, forward: 1, boost: false }, surface, 1 / 72)
        expect(rider.fallen, where).toBe(0)
        expect(rider.position.z - z, where).toBeGreaterThan(5)
      }
    }
  })
})
