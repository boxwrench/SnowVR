import * as THREE from 'three'
import { Caster } from '../powers/Caster'
import { IceRibbon } from '../ride/IceRibbon'
import { createRider, placeRider, type RiderState } from '../ride/riderMotion'
import { RideSurface } from '../ride/RideSurface'
import { RideableDeformationField } from '../snow/RideableDeformationField'
import { ShapeQueue } from '../snow/ShapeQueue'

/** Everything that exists on the mountain, shared by the parts that move and draw it. */
export interface GameWorld {
  readonly snow: RideableDeformationField
  readonly shapes: ShapeQueue
  readonly ribbon: IceRibbon
  readonly surface: RideSurface
  readonly rider: RiderState
  readonly caster: Caster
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
  return { snow, shapes, ribbon, surface, rider, caster, aim: new THREE.Vector3(0, 0, 8) }
}
