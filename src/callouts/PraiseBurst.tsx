import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import type { GameWorld } from '../game/gameWorld'
import { isTricking } from '../tricks/tricks'

const COUNT = 90
const LASTS = 1.5
/** Points along the rainbow, and how far behind the board it reaches at most. */
const LINKS = 36
const REACH = 5
const HALF_WIDTH = 0.42
const FADE = 0.7

const RAINBOW = `
vec3 rainbow(float t) {
  vec3 pink = vec3(1.0, 0.03, 0.4);
  vec3 orange = vec3(1.0, 0.2, 0.03);
  vec3 yellow = vec3(1.0, 0.8, 0.05);
  vec3 green = vec3(0.07, 1.0, 0.25);
  vec3 blue = vec3(0.02, 0.7, 1.0);
  vec3 violet = vec3(0.32, 0.1, 1.0);
  float s = clamp(t, 0.0, 0.999) * 6.0;
  return s < 1.0 ? pink : s < 2.0 ? orange : s < 3.0 ? yellow : s < 4.0 ? green : s < 5.0 ? blue : violet;
}
`

const burstVertex = `
attribute vec4 aSeed;
uniform float uAge;
uniform float uSize;
uniform float uViewportHeight;
varying vec4 vSeed;
varying float vLife;
void main() {
  float angle = aSeed.x * 6.2831853;
  float life = clamp(uAge / (0.8 + aSeed.z * 0.7), 0.0, 1.0);
  float out_ = (1.0 - exp(-3.5 * uAge)) * (0.7 + aSeed.y * 1.7) * uSize;
  float up = 0.9 + (2.0 + aSeed.w * 3.2) * uSize * uAge - 2.6 * uAge * uAge;
  vec4 mvPosition = modelViewMatrix * vec4(cos(angle) * out_, up, sin(angle) * out_, 1.0);
  vSeed = aSeed;
  vLife = life;
  gl_Position = projectionMatrix * mvPosition;
  float metres = (0.24 + aSeed.y * 0.24) * smoothstep(0.0, 0.08, uAge) * (1.0 - life * life);
  gl_PointSize = life >= 1.0 ? 0.0
    : min(120.0, metres * projectionMatrix[1][1] * uViewportHeight * 0.5 / max(0.1, -mvPosition.z));
}
`

/** Stickers: stars and hearts in bright colours with a dark purple edge. */
const burstFragment = `
varying vec4 vSeed;
varying float vLife;
${RAINBOW}
void main() {
  if (vLife >= 1.0) discard;
  vec2 p = (gl_PointCoord - 0.5) * 2.2;
  float turn = sin(vLife * 6.0 + vSeed.x * 40.0) * 0.5;
  p = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * vec2(p.x, -p.y);
  float edge;
  if (vSeed.w < 0.6) {
    float a = atan(p.x, p.y);
    float fold = abs(mod(a + 0.6283185, 1.2566371) - 0.6283185) / 0.6283185;
    edge = mix(1.0, 0.5, fold) - length(p);
  } else {
    vec2 q = vec2(abs(p.x), p.y + 0.15);
    edge = (0.72 - length(vec2(q.x, q.y - sqrt(q.x) * 0.62))) ;
  }
  if (edge < 0.0) discard;
  vec3 color = mix(vec3(0.03, 0.004, 0.12), rainbow(vSeed.z), smoothstep(0.1, 0.16, edge));
  color = mix(color, vec3(1.0), smoothstep(0.35, 0.6, edge) * 0.5);
  gl_FragColor = vec4(color, 1.0);
  #include <colorspace_fragment>
}
`

const trailVertex = `
attribute vec2 aTrail;
varying vec2 vTrail;
void main() {
  vTrail = aTrail;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const trailFragment = `
varying vec2 vTrail;
${RAINBOW}
void main() {
  if (vTrail.y <= 0.01) discard;
  gl_FragColor = vec4(rainbow(vTrail.x), vTrail.y * 0.85);
  #include <colorspace_fragment>
}
`

function createBurst() {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(COUNT * 3), 3))
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(Float32Array.from({ length: COUNT * 4 }, () => Math.random()), 4))
  const uniforms = { uAge: { value: LASTS }, uSize: { value: 1 }, uViewportHeight: { value: 1 } }
  const material = new THREE.ShaderMaterial({ vertexShader: burstVertex, fragmentShader: burstFragment, uniforms, depthWrite: false, transparent: true })
  const points = new THREE.Points(geometry, material)
  points.frustumCulled = false
  points.renderOrder = 4
  const size = new THREE.Vector2()
  points.onBeforeRender = (renderer) => {
    // In VR the active target is the headset layer, not the page canvas.
    const target = renderer.getRenderTarget()
    uniforms.uViewportHeight.value = target ? target.height : renderer.getDrawingBufferSize(size).y
    material.uniformsNeedUpdate = true
  }
  return { points, uniforms }
}

function createTrail() {
  const geometry = new THREE.BufferGeometry()
  const position = new THREE.BufferAttribute(new Float32Array(LINKS * 6), 3).setUsage(THREE.DynamicDrawUsage)
  const band = new THREE.BufferAttribute(new Float32Array(LINKS * 4), 2).setUsage(THREE.DynamicDrawUsage)
  const index: number[] = []
  for (let i = 0; i < LINKS - 1; i += 1) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
  geometry.setAttribute('position', position)
  geometry.setAttribute('aTrail', band)
  geometry.setIndex(index)
  const material = new THREE.ShaderMaterial({
    vertexShader: trailVertex, fragmentShader: trailFragment, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.frustumCulled = false
  mesh.renderOrder = 2
  /** x, y, z, sideways x, sideways z and strength of each link, newest first. */
  return { mesh, position, band, links: new Float32Array(LINKS * 6) }
}

/** Stars and hearts for every callout, and a rainbow behind the board during a trick. */
export function PraiseBurst({ world }: { readonly world: GameWorld }) {
  const { rider, callouts, tricks } = world
  const burst = useMemo(createBurst, [])
  const trail = useMemo(createTrail, [])
  const seen = useMemo(() => ({ count: callouts.count, age: LASTS }), [callouts])

  useEffect(() => () => {
    for (const { geometry, material } of [burst.points, trail.mesh]) {
      geometry.dispose()
      material.dispose()
    }
  }, [burst, trail])

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05)
    const { position, heading } = rider
    seen.age += dt
    if (callouts.count !== seen.count) {
      seen.count = callouts.count
      seen.age = 0
      burst.uniforms.uSize.value = callouts.forTrick ? 1.25 : 0.7
    }
    burst.uniforms.uAge.value = Math.min(seen.age, LASTS)
    burst.points.position.copy(position)

    const { links } = trail
    links.copyWithin(6, 0, (LINKS - 1) * 6)
    const lit = isTricking(tricks) && rider.fallen === 0
    links.set([position.x, position.y + 0.35, position.z, Math.cos(heading), -Math.sin(heading), lit ? 1 : 0], 0)
    let length = 0
    for (let i = 0; i < LINKS; i += 1) {
      const at = i * 6
      if (i > 0) {
        links[at + 5] = Math.max(0, links[at + 5] - dt / FADE)
        length += Math.hypot(links[at] - links[at - 6], links[at + 1] - links[at - 5], links[at + 2] - links[at - 4])
      }
      const strength = links[at + 5] * Math.max(0, 1 - length / REACH)
      for (const side of [0, 1]) {
        const reach = (side * 2 - 1) * HALF_WIDTH
        trail.position.setXYZ(i * 2 + side, links[at] + links[at + 3] * reach, links[at + 1], links[at + 2] + links[at + 4] * reach)
        trail.band.setXY(i * 2 + side, side, strength)
      }
    }
    trail.position.needsUpdate = true
    trail.band.needsUpdate = true
  })

  return (
    <>
      <primitive object={trail.mesh} />
      <primitive object={burst.points} />
    </>
  )
}
