import * as THREE from 'three'
import { type Callouts, createCallouts } from '../callouts/callouts'
import { Caster } from '../powers/Caster'
import { createFlock, type Flock } from '../penguins/flock'
import { FollowTrail } from '../penguins/followTrail'
import { createLove, type Love } from '../penguins/love'
import { IceRibbon } from '../ride/IceRibbon'
import { createRider, placeRider, type RiderState } from '../ride/riderMotion'
import { RideSurface } from '../ride/RideSurface'
import { RideableDeformationField } from '../snow/RideableDeformationField'
import { ShapeQueue } from '../snow/ShapeQueue'
import { createTricks, type Tricks } from '../tricks/tricks'

/** Everything that exists on the mountain, shared by the parts that move and draw it. */
export interface GameWorld {
  readonly snow: RideableDeformationField
  readonly shapes: ShapeQueue
  readonly ribbon: IceRibbon
  readonly surface: RideSurface
  readonly rider: RiderState
  readonly caster: Caster
  readonly flock: Flock
  readonly trail: FollowTrail
  readonly love: Love
  readonly callouts: Callouts
  readonly tricks: Tricks
  /** Where the player points, on the snow. */
  readonly aim: THREE.Vector3
}

export function createGameWorld(): GameWorld {
  const snow = new RideableDeformationField()
  const shapes = new ShapeQueue()
  const ribbon = new IceRibbon()
  const surface = new RideSurface(snow, ribbon)
  const rider = createRider()
  placeRider(rider, surface, 0, 0)
  const caster = new Caster(shapes, ribbon, surface)
  const flock = createFlock(surface.getStandingHeight)
  const trail = new FollowTrail()
  const callouts = createCallouts()
  return { snow, shapes, ribbon, surface, rider, caster, flock, trail, love: createLove(), callouts, tricks: createTricks(), aim: new THREE.Vector3(0, 0, 8) }
}
