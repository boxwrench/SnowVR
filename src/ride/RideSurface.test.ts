import { describe, expect, it } from 'vitest'
import { solidsOf, SCENERY } from '../scenery/sceneryLayout'
import { RideableDeformationField } from '../snow/RideableDeformationField'
import { IceRibbon } from './IceRibbon'
import { createRider, placeRider, stepRider } from './riderMotion'
import { RideSurface } from './RideSurface'

describe('ride surface', () => {
  it('does not let a rider pass through a tree', () => {
    const surface = new RideSurface(new RideableDeformationField(), new IceRibbon())
    const pine = SCENERY.filter(({ kind, x, z }) => kind === 'pine' && Math.abs(x) < 40 && z > 0 && z < 60)
    expect(pine.length).toBeGreaterThan(5)
    for (const tree of pine) {
      const [solid] = solidsOf(tree)
      const rider = createRider()
      placeRider(rider, surface, solid.x, solid.z - solid.radius - 3)
      rider.velocity.z = 12
      let nearest = Infinity
      for (let t = 0; t < 2; t += 1 / 72) {
        stepRider(rider, { turn: 0, forward: 1, boost: false }, surface, 1 / 72)
        nearest = Math.min(nearest, Math.hypot(rider.position.x - solid.x, rider.position.z - solid.z))
      }
      expect(nearest, `tree at ${tree.x}, ${tree.z}`).toBeGreaterThan(solid.radius * 0.35)
    }
  })
})
