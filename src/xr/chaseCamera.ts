/**
 * WebXR's local forward vector is -Z, while the rider's heading zero advances
 * along +Z. Rotate the player origin half a turn to keep the rider in front.
 */
export function getXrChaseYaw(heading: number): number {
  return heading + Math.PI
}

const HIGHEST_RISE = 5
/** Sight is aimed at the rider's chest and kept this far above the snow. */
const CHEST = 1
const CLEARANCE = 0.4

/** Camera height needed to see the rider over whatever snow lies between them. */
export function clearSightHeight(
  rider: { readonly x: number; readonly y: number; readonly z: number },
  cameraX: number,
  cameraY: number,
  cameraZ: number,
  groundHeight: (x: number, z: number) => number,
): number {
  const chest = rider.y + CHEST
  let needed = cameraY
  for (let i = 2; i <= 8; i += 1) {
    const f = i / 8
    const ground = groundHeight(
      rider.x + (cameraX - rider.x) * f,
      rider.z + (cameraZ - rider.z) * f,
    ) + CLEARANCE
    needed = Math.max(needed, chest + (ground - chest) / f)
  }
  return Math.min(needed, cameraY + HIGHEST_RISE)
}
