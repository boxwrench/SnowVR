import type * as THREE from 'three'

/** Share of a slope the body gives back to stay upright; the board keeps all of it. */
const UPRIGHT = 0.65
/** Radians the body may lean from vertical along the direction of travel. */
const FURTHEST_LEAN = 0.2

/** Rotation about the board's side axis that stands the body up on a slope. */
export function uprightPitch(surfaceNormal: THREE.Vector3, heading: number): number {
  const along = surfaceNormal.x * Math.sin(heading) + surfaceNormal.z * Math.cos(heading)
  const slope = Math.atan2(along, surfaceNormal.y)
  const lean = Math.max(-FURTHEST_LEAN, Math.min(FURTHEST_LEAN, slope * (1 - UPRIGHT)))
  return lean - slope
}
