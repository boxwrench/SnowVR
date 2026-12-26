import * as THREE from 'three'
import { type Callouts, createCallouts } from '../callouts/callouts'
import { Caster } from '../powers/Caster'
import { createFlock, type Flock, resetFlock } from '../penguins/flock'
import { FollowTrail } from '../penguins/followTrail'
import { createLove, type Love } from '../penguins/love'
import { IceRibbon } from '../ride/IceRibbon'
import { createRider, placeRider, type RiderState } from '../ride/riderMotion'
import { RideSurface } from '../ride/RideSurface'
import { RideableDeformationField } from '../snow/RideableDeformationField'
import { ShapeQueue } from '../snow/ShapeQueue'
import { type Boulder, createBoulders } from '../scenery/boulders'
import { createRollers, type Rollers, resetRollers } from '../scenery/rollers'
import { type Chase, createChase, resetChase } from '../monster/chase'
import { createQuests, type Quests, resetQuests } from '../quests/quests'
import type { LevelId } from '../levels/levels'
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
  readonly quests: Quests
  readonly boulders: Boulder[]
  readonly rollers: Rollers
  readonly chase: Chase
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
  return { snow, shapes, ribbon, surface, rider, caster, flock, trail, love: createLove(), callouts, tricks: createTricks(), quests: createQuests(), boulders: createBoulders(), rollers: createRollers(), chase: createChase(), aim: new THREE.Vector3(0, 0, 8) }
}

/** Untouched snow, everybody back in their places, and no stars yet. The rider is placed separately. */
export function resetRun({ snow, shapes, ribbon, surface, caster, flock, trail, love, quests, boulders, rollers, chase }: GameWorld, level: LevelId): void {
  shapes.clear()
  snow.clear()
  ribbon.clear()
  caster.release()
  trail.clear()
  resetFlock(flock, surface.getStandingHeight)
  Object.assign(love, createLove())
  resetQuests(quests, level)
  boulders.splice(0, boulders.length, ...createBoulders())
  resetRollers(rollers)
  resetChase(chase)
}
