import { beforeAll, describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { CHARACTERS } from '../character/characters'
import { createGameWorld } from '../game/gameWorld'
import { placeRider, stepRider } from '../ride/riderMotion'
import { windowCentreFor } from '../snow/snowWindow'
import { bakeNow, commitCourse, COURSE_MAP } from './courseMap'
import { COURSE, courseHeight, courseIce, coursePowder, gullyCentre } from './courseProfile'
import { GLACIER, MOUNTAIN, WOODS } from './courses'
import { DT, IDLE, ride } from './testRide'

describe('the bends of Glacier Gulch', () => {
  beforeAll(() => commitCourse(bakeNow(GLACIER)))
  const gulches = GLACIER.gullies.map(([from, to], i) => [i + 1, from, to] as const)

  /** A steady player going down one gulch, carving or not. `strayed` is the most metres off the line. */
  const go = (from: number, to: number, plan: { carve?: boolean; boost?: boolean; pace?: number; glide?: number; lag?: number; aimAt?: number; dt?: number } = {}) => {
    const { carve = false, boost = false, pace, glide, lag = 0, aimAt = 14, dt = DT } = plan
    const world = createGameWorld()
    const { rider, surface, snow, shapes, caster, aim } = world
    placeRider(rider, surface, gullyCentre(from - 6), from - 6)
    rider.velocity.z = 11
    let strayed = 0
    let jolt = 0
    let view = 0
    let seconds = 0
    const recent: number[] = []
    while (seconds < 45 && rider.position.z < to) {
      seconds += dt
      const { position, velocity } = rider
      const ahead = 8 + velocity.length() * 0.35
      const wanted = Math.atan2(gullyCentre(position.z + ahead) - position.x, ahead)
      view += (wanted - view) * (lag > 0 ? 1 - Math.exp(-dt / lag) : 1)
      aim.set(position.x + Math.sin(view) * aimAt, 0, position.z + Math.cos(view) * aimAt)
      if (carve && position.z >= from - 4 && position.z < to - 4) caster.paint('carve', rider, aim)
      else caster.release()
      shapes.step(dt)
      snow.scrollTo(windowCentreFor(position.z, snow.centreZ))
      snow.update(dt, IDLE, 0.15, shapes.active)
      const turn = THREE.MathUtils.clamp((wanted - rider.heading) * 3, -1, 1)
      stepRider(rider, { turn, forward: 1, boost, pace, glide }, surface, dt)
      strayed = Math.max(strayed, Math.abs(position.x - gullyCentre(position.z)))
      recent.push(Math.hypot(velocity.x, velocity.z))
      if (recent.length > 8) jolt = Math.max(jolt, recent.shift()! - recent[recent.length - 1])
    }
    return { arrived: rider.position.z >= to, seconds, strayed, jolt, exit: Math.hypot(rider.velocity.x, rider.velocity.z) }
  }

  it('are wide rivers of ice with deep snow along both banks', () => {
    for (const [, from, to] of gulches) {
      for (let z = from + 12; z < to - 12; z += 4) {
        const line = gullyCentre(z)
        for (const x of [-4, 0, 4]) {
          expect(courseIce(line + x, z), `${x}, ${z}`).toBeGreaterThan(0.9)
          expect(coursePowder(line + x, z)).toBe(0)
        }
        for (const x of [-10, 10]) {
          expect(courseIce(line + x, z)).toBe(0)
          expect(coursePowder(line + x, z)).toBeGreaterThan(0.4)
        }
      }
    }
  })

  it.each(gulches)('are where the seal shines, in gulch %i', (_, from, to) => {
    const { glide } = CHARACTERS.find(({ id }) => id === 'seal')!
    for (const carve of [false, true]) {
      const usual = go(from, to, { carve })
      const seal = go(from, to, { carve, glide })
      expect(seal.arrived).toBe(true)
      expect(seal.seconds, `carve ${carve}`).toBeLessThan(usual.seconds * 0.97)
    }
  })

  it.each(gulches)('slide a rider wide in gulch %i, unless they carve', (_, from, to) => {
    for (const boost of [false, true]) {
      const plain = go(from, to, { boost })
      const carved = go(from, to, { boost, carve: true })
      expect(plain.arrived).toBe(true)
      expect(carved.arrived).toBe(true)
      expect(plain.strayed, `boost ${boost}`).toBeGreaterThan(5.5)
      // Boost flings anybody about, but far less in a groove.
      expect(carved.strayed, `boost ${boost}`).toBeLessThan(boost ? plain.strayed * 0.7 : 4)
      expect(carved.seconds, `boost ${boost}`).toBeLessThan(plain.seconds * 0.78)
      expect(carved.exit).toBeGreaterThan(plain.exit)
    }
  })

  it('make a faster road of a carved groove than of open snow', () => {
    const [, from, to] = gulches[1]
    const { seconds } = go(from, to, { carve: true })
    expect((to - from + 6) / seconds).toBeGreaterThan(15)
  })

  it('reward every character for carving', () => {
    for (const pace of new Set(CHARACTERS.map((one) => one.pace ?? 1))) {
      for (const [, from, to] of gulches) {
        expect(go(from, to, { pace, carve: true }).seconds, `pace ${pace}`).toBeLessThan(go(from, to, { pace }).seconds * 0.8)
      }
    }
  }, 30000)

  it('never hold anybody, however clumsily they carve', () => {
    for (const [, from, to] of gulches) {
      for (const carve of [false, true]) {
        for (const [dt, aimAt, lag] of [[0.0172, 18, 0.5], [0.0122, 18, 0.5], [0.02, 12, 0.2], [0.0135, 9, 0.7]]) {
          const run = go(from, to, { carve, boost: true, dt, aimAt, lag })
          expect(run.arrived, `carve ${carve}, frame ${dt}, aim ${aimAt}, from ${from}`).toBe(true)
          expect(run.seconds).toBeLessThan(25)
        }
      }
    }
  }, 30000)

  it('lose speed gradually, for the sake of whoever wears a headset', () => {
    for (const [, from, to] of gulches) {
      // Over a tenth of a second. Riding into the Big Mountain's meadow at 16 m/s takes 4 off.
      expect(go(from, to).jolt, `gulch from ${from}`).toBeLessThan(4)
      expect(go(from, to, { carve: true }).jolt).toBeLessThan(4)
    }
  })

  it('can be left from a standstill anywhere, on the ice or in the bank', () => {
    for (const [, from, to] of gulches) {
      for (let z = from; z < to; z += 12) {
        for (const x of [-8, 0, 8]) {
          const { rider, surface } = createGameWorld()
          placeRider(rider, surface, gullyCentre(z) + x, z)
          for (let t = 0; t < 6; t += DT) {
            const wanted = Math.atan2(gullyCentre(rider.position.z + 10) - rider.position.x, 10)
            stepRider(rider, { turn: THREE.MathUtils.clamp((wanted - rider.heading) * 3, -1, 1), forward: 1, boost: false }, surface, DT)
          }
          expect(rider.position.z - z, `from ${x}, ${z}`).toBeGreaterThan(20)
        }
      }
    }
  })

  it('are sunk between their banks, with nothing to trip on', () => {
    for (const [, from, to] of gulches) {
      for (let z = from + 14; z < to - 14; z += 6) {
        const line = gullyCentre(z)
        const floor = courseHeight(line, z)
        expect(Math.max(courseHeight(line - 8, z), courseHeight(line + 8, z))).toBeGreaterThan(floor)
      }
      for (let z = from - 8; z < to + 8; z += 0.5) {
        expect(Math.abs(courseHeight(gullyCentre(z + 0.5), z + 0.5) - courseHeight(gullyCentre(z), z))).toBeLessThan(0.3)
      }
    }
  })

  it('are cut by Carve alone, in a groove shallow enough to see over', () => {
    const z = 100
    const x = gullyCentre(z)
    const after = (power: 'carve' | 'push') => {
      const { shapes, snow, surface, rider, caster, aim } = createGameWorld()
      snow.scrollTo(windowCentreFor(z, snow.centreZ))
      placeRider(rider, surface, x, z - 8)
      if (power === 'push') caster.fire('push', 1, rider, aim.set(x, 0, z + 6))
      else caster.paint('carve', rider, aim.set(x, 0, z + 6))
      for (let t = 0; t < 1; t += DT) {
        shapes.step(DT)
        snow.update(DT, IDLE, 0.15, shapes.active)
      }
      return surface
    }
    const carved = after('carve')
    expect(carved.getGroove(x, z)).toBeGreaterThan(0.9)
    expect(carved.getSlick(x, z)).toBeLessThan(0.1)
    expect(carved.getSlick(x - 4, z)).toBeGreaterThan(0.9)
    for (let side = -4; side <= 4; side += 0.5) {
      expect(Math.abs(carved.getSnowHeight(x + side, z) - courseHeight(x + side, z))).toBeLessThan(0.8)
    }
    expect(after('push').getGroove(x, z)).toBe(0)
  })

  it('belong to this course alone', () => {
    expect(ride({ from: 0, to: 40 }).arrived).toBe(true)
    for (const course of [MOUNTAIN, WOODS]) {
      commitCourse(bakeNow(course))
      const { surface } = createGameWorld()
      let slick = 0
      for (let z = 0; z < 450; z += 3) for (const x of [-20, 0, 20]) slick += surface.getSlick(x, z) + surface.getGroove(x, z)
      expect(slick).toBe(0)
      let lowest = 0
      for (let i = 3; i < COURSE_MAP.length; i += 4) lowest = Math.min(lowest, COURSE_MAP[i])
      expect(lowest).toBe(0)
    }
    commitCourse(bakeNow(GLACIER))
    expect(COURSE.id).toBe('glacier')
  })
})
