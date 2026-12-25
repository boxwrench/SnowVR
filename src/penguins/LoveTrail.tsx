import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import type { GameWorld } from '../game/gameWorld'
import { createTrailPoint } from './followTrail'
import { STRANDS, strandGlow } from './love'

const LINKS = 48
/** Metres long and wide, for the first penguin and for the whole flock. */
const LENGTH = [4, 18] as const
const HALF_WIDTH = [0.22, 0.75] as const
/** Clear of the groove and its banks. */
const LIFT = 0.16
/** Kept faint: it is there to be noticed, not looked at. */
const STRENGTH = [0.3, 0.55] as const
/** Share left of what was drawn in the air, where it would hang across the view. */
const IN_AIR = 0.12

const vertexShader = `
attribute vec3 aBand;
varying vec3 vBand;
void main() {
  vBand = aBand;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

/** Strands of light that weave slowly around each other. aBand is across (-1 to 1), metres back, and brightness. */
const fragmentShader = `
uniform float uGlow[${STRANDS}];
uniform float uLength;
uniform float uStrength;
uniform float uTravelled;
varying vec3 vBand;
void main() {
  vec3 colors[${STRANDS}];
  colors[0] = vec3(1.0, 0.12, 0.42);
  colors[1] = vec3(1.0, 0.5, 0.08);
  colors[2] = vec3(0.1, 0.85, 0.5);
  colors[3] = vec3(0.3, 0.25, 1.0);
  // Fixed to the ground, so the light is left behind and does not crawl.
  float along = uTravelled - vBand.y;
  vec3 color = vec3(0.0);
  float light = 0.0;
  for (int i = 0; i < ${STRANDS}; i += 1) {
    float phase = float(i) * 1.5707963;
    float off = (vBand.x - 0.68 * sin(along * 0.55 + phase)) / 0.24;
    float strand = exp(-off * off) * uGlow[i];
    color += colors[i] * strand;
    light += strand;
  }
  float fade = smoothstep(0.3, 1.4, vBand.y) * (1.0 - smoothstep(0.35, 1.0, vBand.y / uLength));
  float alpha = min(1.0, light) * fade * vBand.z * uStrength;
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(color / max(light, 0.001), alpha);
  #include <colorspace_fragment>
}
`

function createRibbon() {
  const geometry = new THREE.BufferGeometry()
  const position = new THREE.BufferAttribute(new Float32Array(LINKS * 6), 3).setUsage(THREE.DynamicDrawUsage)
  const band = new THREE.BufferAttribute(new Float32Array(LINKS * 6), 3).setUsage(THREE.DynamicDrawUsage)
  const index: number[] = []
  for (let i = 0; i < LINKS - 1; i += 1) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
  geometry.setAttribute('position', position)
  geometry.setAttribute('aBand', band)
  geometry.setIndex(index)
  const uniforms = {
    uGlow: { value: new Array<number>(STRANDS).fill(0) },
    uLength: { value: 1 },
    uStrength: { value: 0 },
    uTravelled: { value: 0 },
  }
  const material = new THREE.ShaderMaterial({
    vertexShader, fragmentShader, uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.frustumCulled = false
  mesh.renderOrder = 1
  mesh.visible = false
  return { mesh, position, band, uniforms }
}

/** The light the rescued penguins leave behind the board. It grows with each of them. */
export function LoveTrail({ world }: { readonly world: GameWorld }) {
  const ribbon = useMemo(createRibbon, [])
  const state = useMemo(() => ({
    point: createTrailPoint(), lastX: 0, lastZ: 0, shown: 0,
  }), [])

  useEffect(() => () => {
    ribbon.mesh.geometry.dispose()
    ribbon.mesh.material.dispose()
  }, [ribbon])

  useFrame((_, delta) => {
    const { love, rider, trail } = world
    const { mesh, position, band, uniforms } = ribbon
    const { point } = state
    const moved = Math.hypot(rider.position.x - state.lastX, rider.position.z - state.lastZ)
    // Put back after a fall or at the top: there is no path from there to here.
    if (moved < 5) uniforms.uTravelled.value = (uniforms.uTravelled.value + moved) % 1142.3973
    else state.shown = 0
    state.lastX = rider.position.x
    state.lastZ = rider.position.z

    const speed = rider.velocity.length()
    const wanted = rider.fallen > 0 ? 0 : THREE.MathUtils.smoothstep(speed, 2, 9)
    state.shown += (wanted - state.shown) * (1 - Math.exp(-(rider.fallen > 0 ? 12 : 3) * Math.min(delta, 0.05)))
    uniforms.uStrength.value = state.shown
      * (THREE.MathUtils.lerp(STRENGTH[0], STRENGTH[1], love.level) + love.pulse * 0.2)
    mesh.visible = love.level > 0.01 && uniforms.uStrength.value > 0.01
    if (!mesh.visible) return

    for (let i = 0; i < STRANDS; i += 1) uniforms.uGlow.value[i] = strandGlow(love.level, i)
    const length = THREE.MathUtils.lerp(LENGTH[0], LENGTH[1], love.level)
    const half = THREE.MathUtils.lerp(HALF_WIDTH[0], HALF_WIDTH[1], love.level)
    uniforms.uLength.value = length
    // The path is recorded in short steps; measuring from the board itself keeps it from twitching.
    trail.sample(0, point)
    const gap = point.x === 0 && point.z === 0 ? 0
      : Math.hypot(rider.position.x - point.x, rider.position.y - point.y, rider.position.z - point.z)
    for (let i = 0; i < LINKS; i += 1) {
      const back = (i / (LINKS - 1)) * length
      if (back <= gap) {
        point.x = rider.position.x
        point.y = rider.position.y
        point.z = rider.position.z
        point.heading = rider.heading
        point.grounded = rider.grounded
      } else {
        trail.sample(back - gap, point)
      }
      const acrossX = Math.cos(point.heading) * half
      const acrossZ = -Math.sin(point.heading) * half
      for (const side of [-1, 1]) {
        const at = i * 2 + (side + 1) / 2
        position.setXYZ(at, point.x + acrossX * side, point.y + LIFT, point.z + acrossZ * side)
        band.setXYZ(at, side, back, point.grounded ? 1 : IN_AIR)
      }
    }
    position.needsUpdate = true
    band.needsUpdate = true
  })

  return <primitive object={ribbon.mesh} />
}
