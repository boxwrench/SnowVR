import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { COURSE, courseHeight, gullyCentre } from '../course/courseProfile'
import { createGameWorld } from '../game/gameWorld'
import { createRider, placeRider, stepRider } from '../ride/riderMotion'
import { FollowTrail } from './followTrail'
import { createFlock, recordTrail, resetFlock, stepFlock, type Flock } from './flock'
import { createPenguinGeometry, createWingGeometry } from './penguinGeometry'

const DT = 1 / 72

/** Carries a rider along the course, `lift` metres above the snow. */
function travel(
  from: number,
  to: number,
  flock: Flock,
  trail: FollowTrail,
  lift: (z: number) => number = () => 0,
  each: () => void = () => {},
) {
  const rider = createRider()
  for (let z = from; z <= to; z += 14 * DT) {
    rider.position.set(gullyCentre(z), courseHeight(gullyCentre(z), z) + lift(z), z)
    rider.grounded = lift(z) === 0
    rider.velocity.set(0, 0, 14)
    trail.record(rider)
    stepFlock(flock, rider, trail, DT, courseHeight)
    each()
  }
  return rider
}

const followers = (flock: Flock) => flock.birds.filter(({ mood }) => mood === 'sliding' || mood === 'joining')
const settle = (flock: Flock, trail: FollowTrail, rider: ReturnType<typeof createRider>, seconds = 3) => {
  for (let t = 0; t < seconds; t += DT) stepFlock(flock, rider, trail, DT, courseHeight)
}

describe('penguins', () => {
  it('each come along as soon as the rider goes near', () => {
    const { birds } = createFlock(courseHeight)
    for (const [i, { homeX, homeZ }] of birds.slice(0, 12).entries()) {
      const flock = createFlock(courseHeight)
      const rider = createRider()
      const visit = (distance: number) => {
        rider.position.set(homeX, courseHeight(homeX, homeZ - distance), homeZ - distance)
        stepFlock(flock, rider, new FollowTrail(), DT, courseHeight)
        return flock.birds[i].mood
      }
      expect(visit(22), `penguin ${i} from afar`).toBe('waiting')
      expect(visit(13), `penguin ${i} up close`).toBe('joining')
      // And is in line within the second.
      for (let t = 0; t < 0.7; t += DT) visit(13)
      expect(flock.birds[i].mood).toBe('sliding')
    }
  })

  it('are all along by the end of each obstacle, even if it was jumped', () => {
    const flock = createFlock(courseHeight)
    const trail = new FollowTrail()
    let from = 0
    for (const [i, end] of [COURSE.powders[0][1], COURSE.walls[0][1], COURSE.gullies[0][1], COURSE.chasms[0][1]].entries()) {
      travel(from, end + 1, flock, trail)
      expect(followers(flock), `after ${end}`).toHaveLength((i + 1) * 3)
      from = end + 1
    }
  })

  it('ride where a player in a headset can see them', () => {
    const flock = createFlock(courseHeight)
    const trail = new FollowTrail()
    const rider = travel(0, 420, flock, trail)
    for (const { position } of followers(flock)) {
      // The view is about 7 m behind the rider; a Quest 3 shows some 50 degrees to each side.
      const ahead = position.z - (rider.position.z - 7.3)
      const angle = Math.atan2(Math.abs(position.x - rider.position.x), ahead)
      expect((angle * 180) / Math.PI).toBeLessThan(48)
    }
  })

  it('close up into a line where there is no room beside the rider', () => {
    const flock = createFlock(courseHeight)
    const trail = new FollowTrail()
    const rider = travel(0, 380, flock, trail)
    const narrow = (x: number, z: number) => courseHeight(0, z) + (Math.abs(x - rider.position.x) > 1.5 ? 5 : 0)
    for (let t = 0; t < 2; t += DT) stepFlock(flock, rider, trail, DT, narrow)
    for (const { position } of followers(flock)) expect(Math.abs(position.x - rider.position.x)).toBeLessThan(1.5)
  })

  it('a dozen follow into the village without bumping into each other', () => {
    const flock = createFlock(courseHeight)
    const trail = new FollowTrail()
    travel(0, 420, flock, trail)
    const birds = followers(flock)
    expect(birds).toHaveLength(12)
    for (const [i, bird] of birds.entries()) {
      for (const other of birds.slice(i + 1)) {
        expect(bird.position.distanceTo(other.position)).toBeGreaterThan(1.3)
      }
    }
  })

  it('repeat the rider\'s jumps', () => {
    const flock = createFlock(courseHeight)
    const trail = new FollowTrail()
    travel(0, 360, flock, trail)
    let highest = 0
    const jump = (z: number) => (z > 372 && z < 384 ? Math.sin(((z - 372) / 12) * Math.PI) * 4 : 0)
    travel(360, 410, flock, trail, jump, () => {
      const bird = followers(flock)[0]
      highest = Math.max(highest, bird.position.y - courseHeight(bird.position.x, bird.position.z))
    })
    expect(highest).toBeGreaterThan(3.5)
    expect(highest).toBeLessThan(4.6)
  })

  it('wait at the edge with a rider who fell', () => {
    const flock = createFlock(courseHeight)
    const trail = new FollowTrail()
    const rider = travel(0, 326, flock, trail, (z) => (z > 320 ? 8 : 0))
    const checkpoint = new THREE.Vector3(0, courseHeight(0, 313.5), 313.5)
    trail.rewindTo(checkpoint)
    rider.position.copy(checkpoint)
    rider.velocity.set(0, 0, 0)
    trail.record(rider)
    settle(flock, trail, rider)
    expect(followers(flock)).toHaveLength(12)
    for (const { position } of followers(flock)) {
      expect(position.z).toBeLessThan(checkpoint.z + 1)
      expect(position.y).toBeGreaterThan(checkpoint.y - 1)
    }
  })

  it.each([['forwards', 285, 0], ['back uphill from the far side', 352, Math.PI]])(
    'never follow a rider falling %s into the chasm', (_, z, heading) => {
      const { rider, surface, flock, trail } = createGameWorld()
      placeRider(rider, surface, 0, z)
      rider.heading = heading
      let fell = false
      let sunk = 0
      for (let t = 0; t < 9; t += DT) {
        stepRider(rider, { turn: 0, forward: fell ? 0 : 1, boost: false }, surface, DT)
        recordTrail(trail, rider)
        stepFlock(flock, rider, trail, DT, surface.getStandingHeight)
        const inGap = followers(flock).filter(({ position }) => position.z > 323 && position.z < 339)
        for (const { position } of inGap) sunk = Math.max(sunk, rider.checkpoint.y - position.y)
        if (rider.event === 'fall') {
          fell = true
          expect(followers(flock).length).toBeGreaterThan(5)
          expect(inGap).toHaveLength(0)
        }
      }
      expect(fell).toBe(true)
      expect(sunk).toBeLessThan(1)
      for (const { position } of followers(flock)) expect(position.y).toBeGreaterThan(rider.checkpoint.y - 2)
    })

  it('go back to their places when the run restarts', () => {
    const flock = createFlock(courseHeight)
    const trail = new FollowTrail()
    travel(0, 420, flock, trail)
    resetFlock(flock, courseHeight)
    const fresh = createFlock(courseHeight)
    expect(flock.birds.map(({ position }) => position.toArray()))
      .toEqual(fresh.birds.map(({ position }) => position.toArray()))
    expect(followers(flock)).toHaveLength(0)
  })

  it('cheer a big clean landing, but not a clumsy or a small one', () => {
    const land = (airTime: number, landingQuality: number) => {
      const flock = createFlock(courseHeight)
      const trail = new FollowTrail()
      const rider = travel(0, 200, flock, trail)
      Object.assign(rider, { event: 'land', airTime, landingQuality })
      stepFlock(flock, rider, trail, DT, courseHeight)
      return followers(flock).every(({ cheer }) => cheer > 0)
    }
    expect(land(1, 0.9)).toBe(true)
    expect(land(1, 0.5)).toBe(false)
    expect(land(0.4, 0.95)).toBe(false)
  })

  it('greet the rider at the village', () => {
    const flock = createFlock(courseHeight)
    const trail = new FollowTrail()
    travel(0, 430, flock, trail)
    const villagers = flock.birds.filter(({ mood }) => mood === 'cheering')
    expect(villagers).toHaveLength(20)
    for (const { position } of villagers) expect(Math.abs(position.x)).toBeGreaterThan(7)
  })

  it('stay cheap enough for a crowd', () => {
    const count = (geometry: THREE.BufferGeometry) => geometry.attributes.position.count / 3
    expect(count(createPenguinGeometry()) + 2 * count(createWingGeometry())).toBeLessThanOrEqual(700)
  })
})
