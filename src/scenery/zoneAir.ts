import * as THREE from 'three'
import { COURSE } from '../course/courseProfile'
import type { Course } from '../course/courses'
import { HORIZON_COLOR, SHADE_COLOR, ZENITH_COLOR } from '../environment/atmosphereConfig'

export interface Air {
  readonly horizon: THREE.Color
  readonly zenith: THREE.Color
  /** Skylight that fills every shadow. */
  readonly shade: THREE.Color
}

function air(horizon: string, zenith: string, shade: string): Air {
  return { horizon: new THREE.Color(horizon), zenith: new THREE.Color(zenith), shade: new THREE.Color(shade) }
}

type Place = readonly [number, Air]
const known = new Map<Course, readonly Place[]>()

/** The colour of the air at points along a run, blended between them. */
function placesOf(course: Course): readonly Place[] {
  let places = known.get(course)
  if (!places) {
    places = course.air.map(([z, ...colours]) => [z, air(...colours)] as const)
    known.set(course, places)
  }
  return places
}

export function createAir(): Air {
  return air(HORIZON_COLOR, ZENITH_COLOR, SHADE_COLOR)
}

/** Writes the air at a distance down the run into `out`. */
export function airAt(z: number, out: Air, course: Course = COURSE): Air {
  const places = placesOf(course)
  let next = places.findIndex(([at]) => at > z)
  if (next === -1) next = places.length
  const [fromZ, from] = places[Math.max(0, next - 1)]
  const [toZ, to] = places[Math.min(places.length - 1, next)]
  const blend = toZ === fromZ ? 0 : THREE.MathUtils.smoothstep(z, fromZ, toZ)
  out.horizon.lerpColors(from.horizon, to.horizon, blend)
  out.zenith.lerpColors(from.zenith, to.zenith, blend)
  out.shade.lerpColors(from.shade, to.shade, blend)
  return out
}
