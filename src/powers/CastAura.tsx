import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import type { GameWorld } from '../game/gameWorld'
import type { PowerId } from '../snow/snowShape'
import { createGlow, stepGlow } from './castGlow'

const COUNT = 150
const KIND: Record<PowerId, number> = { raise: 0, push: 1, carve: 2, freeze: 3 }

/** Every particle's path is worked out here, so the aura costs the headset one draw and no uploads. */
const vertexShader = `
attribute vec4 aSeed;
uniform float uTime;
uniform float uAge;
uniform float uEnergy;
uniform float uKind;
uniform float uViewportHeight;
varying float vLife;
varying float vTint;
varying float vSpin;
const float TAU = 6.2831853;
void main() {
  float angle = aSeed.x * TAU;
  float speed = 0.8 + aSeed.z * 0.7;
  float life = fract(uTime * speed + aSeed.y);
  vec3 at;
  float metres;
  float shown = 1.0;
  if (uKind < 0.5) {
    // Raise: gold sparks spiral up around the penguin.
    angle += life * 4.0;
    float reach = 0.75 - life * 0.2;
    at = vec3(cos(angle) * reach, 0.1 + life * 2.3, sin(angle) * reach);
    metres = 0.3 * (1.0 - life * 0.5);
    shown = step(aSeed.w, 0.75);
  } else if (uKind < 1.5) {
    // Push: one ring bursts outward from the chest.
    life = clamp(uAge / (0.35 + aSeed.z * 0.35), 0.0, 1.0);
    float reach = 0.35 + (1.0 - pow(1.0 - life, 2.5)) * (1.5 + aSeed.y * 0.7);
    at = vec3(cos(angle) * reach, 0.9 + (aSeed.w - 0.5) * 0.5, sin(angle) * reach);
    metres = 0.3;
  } else if (uKind < 2.5) {
    // Carve: flames lick up from both edges of the board and stream back.
    float side = aSeed.x < 0.5 ? -1.0 : 1.0;
    float sway = sin(uTime * 9.0 + aSeed.w * TAU) * 0.12 * life;
    at = vec3(side * (0.3 + aSeed.w * 0.12 - life * 0.16) + sway,
      0.1 + life * (1.0 + aSeed.z * 1.3),
      (fract(aSeed.x * 2.0) - 0.5) * 2.1 - life * 0.7);
    metres = 0.5 * (1.0 - life * 0.75);
  } else {
    // Freeze: crystals circle slowly and twinkle.
    angle += uTime * (0.8 + aSeed.z);
    float reach = 0.7 + aSeed.w * 0.35;
    at = vec3(cos(angle) * reach, 0.15 + aSeed.y * 1.8 + sin(uTime * 2.0 + angle) * 0.1, sin(angle) * reach);
    metres = 0.26 * (0.45 + 0.55 * abs(sin(uTime * 5.0 + aSeed.w * 40.0)));
    life = 0.25;
    shown = step(aSeed.z, 0.55);
  }
  vLife = life;
  vTint = aSeed.w;
  vSpin = uTime + aSeed.x * TAU;
  vec4 mvPosition = modelViewMatrix * vec4(at, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  gl_PointSize = shown * step(0.001, uEnergy) * min(140.0,
    metres * (0.5 + 0.5 * uEnergy) * projectionMatrix[1][1] * uViewportHeight * 0.5 / max(0.1, -mvPosition.z));
}
`

const fragmentShader = `
uniform float uEnergy;
uniform float uKind;
varying float vLife;
varying float vTint;
varying float vSpin;
void main() {
  if (uEnergy <= 0.001) discard;
  vec2 p = (gl_PointCoord - 0.5) * 2.0;
  float radius = length(p);
  float alpha;
  vec3 color;
  if (uKind > 1.5 && uKind < 2.5) {
    // A teardrop, pointed at the top: yellow heart, orange body, hot pink tips.
    float width = mix(0.35, 1.0, smoothstep(-1.0, 0.5, p.y));
    float flame = length(vec2(p.x / width, p.y));
    alpha = smoothstep(1.0, 0.25, flame) * (1.0 - vLife) * 0.8;
    color = mix(vec3(1.0, 0.78, 0.18), vec3(1.0, 0.3, 0.03), smoothstep(0.0, 0.45, vLife + flame * 0.25));
    color = mix(color, vec3(1.0, 0.06, 0.42), smoothstep(0.45, 0.95, vLife));
  } else {
    // A four-pointed star, turning slowly.
    float c = cos(vSpin);
    float s = sin(vSpin);
    vec2 q = abs(mat2(c, -s, s, c) * p);
    float star = max(0.0, 1.0 - radius) * 0.35 + smoothstep(0.12, 0.0, q.x * q.y * 4.0) * smoothstep(1.0, 0.2, radius);
    alpha = star * (1.0 - vLife * vLife);
    if (uKind < 0.5) color = mix(vec3(1.0, 0.62, 0.12), vec3(1.0, 0.25, 0.6), step(0.7, vTint));
    else if (uKind < 1.5) color = mix(vec3(1.0, 0.25, 0.3), vec3(1.0, 0.2, 0.75), vTint);
    else color = mix(vec3(0.1, 0.75, 1.0), vec3(0.5, 0.45, 1.0), vTint);
  }
  alpha *= smoothstep(0.0, 0.5, uEnergy);
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(color, alpha);
  #include <colorspace_fragment>
}
`

/** Flames, frost, sparks or a shockwave around the penguin while a power is used. */
export function CastAura({ world }: { readonly world: GameWorld }) {
  const { points, uniforms } = useMemo(() => {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(COUNT * 3), 3))
    geometry.setAttribute('aSeed', new THREE.BufferAttribute(Float32Array.from({ length: COUNT * 4 }, () => Math.random()), 4))
    const uniforms = {
      uTime: { value: 0 },
      uAge: { value: 0 },
      uEnergy: { value: 0 },
      uKind: { value: 0 },
      uViewportHeight: { value: 1 },
    }
    const material = new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, transparent: true, depthWrite: false })
    const points = new THREE.Points(geometry, material)
    points.frustumCulled = false
    points.renderOrder = 3
    const size = new THREE.Vector2()
    points.onBeforeRender = (renderer) => {
      // In VR the active target is the headset layer, not the page canvas.
      const target = renderer.getRenderTarget()
      uniforms.uViewportHeight.value = target ? target.height : renderer.getDrawingBufferSize(size).y
      material.uniformsNeedUpdate = true
    }
    return { points, uniforms }
  }, [])
  const glow = useMemo(createGlow, [])

  useEffect(() => () => {
    points.geometry.dispose()
    points.material.dispose()
  }, [points])

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05)
    stepGlow(glow, world.caster, world.rider.fallen > 0, dt)
    uniforms.uTime.value = (uniforms.uTime.value + dt) % 1000
    uniforms.uAge.value = glow.age
    uniforms.uEnergy.value = glow.energy
    uniforms.uKind.value = KIND[glow.power]
  })

  return <primitive object={points} />
}
