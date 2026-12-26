import * as THREE from 'three'
import { canyonHalfWidth, chasmDepth, COURSE, gullyCentre } from '../course/courseProfile'

export type AnimalKind = 'reindeer' | 'hare' | 'goat' | 'seal' | 'eagle'
export const ANIMAL_KINDS: readonly AnimalKind[] = ['reindeer', 'hare', 'goat', 'seal', 'eagle']

export interface Animal {
  readonly kind: AnimalKind
  readonly position: THREE.Vector3
  heading: number
  mood: 'idle' | 'graze' | 'flee' | 'fly'
  /** Seconds, offset so no two move together. */
  clock: number
  /** Nose-down tilt, and sideways lean. */
  pitch: number
  roll: number
  /** Seconds a hare keeps running. */
  fright: number
}

type HeightAt = (x: number, z: number) => number

const STARTLE = 14
const HARE_SPEED = 9
const FRIGHT_SECONDS = 1.6
/** Nothing but the eagle ever comes closer to the riding line than this. */
const KEEP_CLEAR = 7.5
const EAGLE_RADIUS = 24
const EAGLE_HEIGHT = 21

const HOMES: readonly (readonly [AnimalKind, number, number])[] = [
  ['reindeer', 15, 32], ['reindeer', 19, 37], ['reindeer', -16, 50], ['reindeer', -20, 56], ['reindeer', 17, 498],
  ['hare', 9.5, 14], ['hare', -9.5, 34], ['hare', 10, 62], ['hare', -10, 88], ['hare', 9.5, 112], ['hare', -9.5, 414],
  ['goat', 1, 172], ['goat', -1, 203], ['goat', 1, 246], ['goat', -1, 284],
  ['seal', 11.6, 426], ['seal', 13.2, 429], ['seal', -11.8, 436], ['seal', -13, 449], ['seal', 12, 457],
  ['eagle', 0, 0],
]

/** The nearest place with a canyon to climb, if this course has one. */
function onRock(z: number): number {
  let nearest = z
  let distance = Infinity
  for (const [from, to] of COURSE.canyons) {
    const at = THREE.MathUtils.clamp(z, from + 6, to - 6)
    if (Math.abs(at - z) < distance) [nearest, distance] = [at, Math.abs(at - z)]
  }
  return nearest
}

export function createAnimals(heightAt: HeightAt): Animal[] {
  return HOMES.map(([kind, homeX, homeZ], i) => {
    // Goats are given only a side: they stand up on the canyon blocks.
    const sideways = (z: number) => (kind === 'goat' ? gullyCentre(z) + homeX * (canyonHalfWidth(z) + 6) : homeX + (kind === 'hare' ? gullyCentre(z) : 0))
    let z = kind === 'goat' ? onRock(homeZ) : homeZ
    while (chasmDepth(sideways(z), z) > 0 || chasmDepth(sideways(z), z - 3) > 0) z += 4
    const x = sideways(z)
    const position = new THREE.Vector3(x, kind === 'eagle' ? 0 : heightAt(x, z), z)
    if (kind === 'eagle') position.set(EAGLE_RADIUS, heightAt(0, 30) + EAGLE_HEIGHT, 30)
    return {
      kind,
      position,
      heading: kind === 'goat' ? -Math.sign(homeX) * 1.3 : (i * 2.4) % 6.28,
      mood: kind === 'reindeer' ? 'graze' : kind === 'eagle' ? 'fly' : 'idle',
      clock: i * 1.7,
      pitch: 0,
      roll: 0,
      fright: 0,
    }
  })
}

function stepHare(hare: Animal, rider: THREE.Vector3, dt: number, heightAt: HeightAt): void {
  const { position } = hare
  if (Math.hypot(rider.x - position.x, rider.z - position.z) < STARTLE) hare.fright = FRIGHT_SECONDS
  if (hare.fright <= 0) {
    hare.mood = 'idle'
    hare.pitch = 0
    return
  }
  hare.mood = 'flee'
  hare.fright -= dt
  const side = Math.sign(position.x - gullyCentre(position.z)) || 1
  // Always outward and a little downhill, so never across the rider's path.
  hare.heading = side * (1.05 + Math.sin(hare.clock * 5) * 0.35)
  position.x += Math.sin(hare.heading) * HARE_SPEED * dt
  position.z += Math.cos(hare.heading) * HARE_SPEED * dt
  position.x = THREE.MathUtils.clamp(position.x, -50, 50)
  const line = gullyCentre(position.z)
  if (Math.abs(position.x - line) < KEEP_CLEAR) position.x = line + side * KEEP_CLEAR
  const hop = hare.clock * 13
  position.y = heightAt(position.x, position.z) + Math.abs(Math.sin(hop)) * 0.45
  hare.pitch = -Math.cos(hop) * Math.sign(Math.sin(hop)) * 0.35
}

/** Small lives going on beside the run. None of them affects the game. */
export function stepAnimals(animals: readonly Animal[], rider: THREE.Vector3, dt: number, heightAt: HeightAt): void {
  for (const animal of animals) {
    animal.clock += dt
    const { clock, position } = animal
    if (animal.kind === 'hare') {
      stepHare(animal, rider, dt, heightAt)
    } else if (animal.kind === 'reindeer') {
      // Head down for a while, then up to look around.
      const grazing = Math.sin(clock * 0.45) > -0.3
      animal.pitch += ((grazing ? 0.2 : -0.06) - animal.pitch) * Math.min(1, dt * 2)
    } else if (animal.kind === 'goat') {
      animal.heading += Math.sin(clock * 0.6) * 0.12 * dt
    } else if (animal.kind === 'seal') {
      animal.roll = Math.sin(clock * 0.5) * 0.16
      animal.pitch = Math.max(0, Math.sin(clock * 0.8)) * -0.12
    } else {
      // Circles over the player, drifting along with them.
      const angle = clock * 0.38
      const height = heightAt(0, rider.z) + EAGLE_HEIGHT + Math.sin(clock * 0.5) * 2
      position.set(Math.sin(angle) * EAGLE_RADIUS, height, rider.z + 34 + Math.cos(angle) * EAGLE_RADIUS)
      animal.heading = angle + Math.PI / 2
      animal.roll = -0.42
    }
  }
}
