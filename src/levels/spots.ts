import { gullyCentre } from '../course/courseProfile'
import { COURSES } from '../course/courses'
import { STARS } from '../quests/stars'
import type { PowerId } from '../snow/snowShape'
import { type LevelId, LEVELS } from './levels'
import type { Progress } from './progress'

/** Somewhere worth trying on its own, a short run-up before it. Only playtest mode offers these. */
export interface Spot {
  readonly name: string
  readonly z: number
  /** The riding line if left out. */
  readonly x?: number
  /** Ready in the hand on arrival. */
  readonly power?: PowerId
}

const START: Spot = { name: 'The start', z: 0 }
const VILLAGE: Spot = { name: 'The village', z: 428 }

const tape = (id: LevelId): Spot => {
  const { x, z } = COURSES[id].tape
  return { name: 'Hidden mixtape', x, z: z - 14 }
}

/** In the order they are met, except the tape, which is off to one side. */
export const SPOTS: Record<LevelId, readonly Spot[]> = {
  bowl: [
    START,
    { name: 'First jump', z: 20 },
    { name: 'Big jump', z: 74 },
    { name: 'First gap', z: 136, power: 'raise' },
    { name: 'Two more jumps', z: 200 },
    { name: 'Second gap', z: 288, power: 'raise' },
    tape('bowl'),
    { name: 'Last jump and village', z: 352 },
  ],
  woods: [
    START,
    { name: 'Deep snow', z: 36, power: 'freeze' },
    { name: 'First river', z: 124, power: 'freeze' },
    { name: 'Winding bends', z: 180, power: 'freeze' },
    { name: 'Second river', z: 298, power: 'freeze' },
    { name: 'More deep snow', z: 345, power: 'freeze' },
    tape('woods'),
    VILLAGE,
  ],
  canyon: [
    START,
    { name: 'Two snow walls', z: 54, power: 'push' },
    { name: 'Big jump', z: 138 },
    { name: 'Rolling boulders', z: 188, power: 'push' },
    { name: 'The gap', z: 294, power: 'raise' },
    { name: 'Last wall and boulder', z: 341, power: 'push' },
    tape('canyon'),
    VILLAGE,
  ],
  glacier: [
    START,
    { name: 'First ice river', z: 36, power: 'carve' },
    { name: 'The gap', z: 164, power: 'raise' },
    { name: 'Blue canyon river', z: 214, power: 'carve' },
    { name: 'Snow wall', z: 344, power: 'push' },
    { name: 'Last jump', z: 384 },
    tape('glacier'),
    VILLAGE,
  ],
  monster: [
    START,
    { name: 'It wakes', z: 14 },
    { name: 'First gap', z: 98, power: 'raise' },
    { name: 'First ambush', z: 168, power: 'push' },
    { name: 'Second gap', z: 300, power: 'raise' },
    { name: 'Second ambush', z: 345, power: 'push' },
    tape('monster'),
    { name: 'A new friend', z: 428 },
  ],
  mountain: [
    START,
    { name: 'Deep powder', z: 50, power: 'freeze' },
    { name: 'Snow wall', z: 128, power: 'push' },
    { name: 'Winding gully', z: 168, power: 'carve' },
    { name: 'The big chasm', z: 294, power: 'raise' },
    { name: 'Ice arches', z: 350 },
    tape('mountain'),
    VILLAGE,
  ],
}

/** Where to stand for it, on the course being ridden now. */
export function placeOf({ x, z }: Spot): { x: number; z: number } {
  return { x: x ?? gullyCentre(z), z }
}

/** Every level finished and every star held, so nothing is locked. */
export function everything(): Progress {
  return {
    finished: LEVELS.map(({ id }) => id),
    stars: Object.fromEntries(LEVELS.map(({ id }) => [id, STARS])),
  }
}
