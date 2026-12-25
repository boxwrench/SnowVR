import * as THREE from 'three'
import { withPreservedRenderTarget } from '../rendering/renderTargetState'
import type { RideableDeformationBrush } from './RideableDeformationField'
import {
  createDecaySchedule,
  RAISED_SNOW_DECAY_PER_SECOND,
  stepDecaySchedule,
} from './decaySchedule'
import { deformationHeightChunk } from './deformationHeightChunk'
import { getReferenceFrameScale } from './simulationTiming'
import { LOOSE_SNOW_SLOPE, MAX_SLIDE_RATE, MIN_SLIDE_FLOW, METRES_PER_BERM_UNIT } from './slide'
import { TERRAIN_SIZE } from './terrainMath'

// High-fidelity FBO ping-pong compute shader: 4-channel surface state (R=depth, G=berm/height, B=ice, A=wetness)
const deformationSimFragmentShader = `
uniform sampler2D uCurrentState;
uniform vec2 uResolution;
uniform vec3 uBrushPos; // (x, z, radius)
uniform float uBrushDepth; // Positive = depress/trench, negative = build height/mound/spire
uniform float uBrushBerm;  // Side berm height multiplier
uniform float uBrushIce;   // Ice compression factor
uniform float uBrushWetness; // Water slush factor
uniform float uMaxDepression; // Stamping never pushes past these caps...
uniform float uMaxBerm;       // ...but never lowers taller existing snow
uniform float uWindDecay;  // Refill decay speed
uniform float uSurfaceSeconds; // Decay time owed this frame; usually zero
uniform float uRaisedSeconds;
uniform float uCentreZ; // World z at the middle of the window
uniform float uFrameScale; // Stamp amount relative to one 72 Hz reference frame

varying vec2 vUv;

${deformationHeightChunk}
// Raised snow moving from one texel to a neighbour. Mirrors slideStep in slide.ts.
float slideFlow(vec4 from, vec4 to, float holdable, float rate) {
  float excess = sampleDeformationHeight(from) - sampleDeformationHeight(to) - holdable;
  float flow = min(from.g * 0.25, rate * max(0.0, excess) / ${METRES_PER_BERM_UNIT.toFixed(2)})
    * (1.0 - from.b) * (1.0 - from.a);
  return flow < ${MIN_SLIDE_FLOW.toFixed(5)} ? 0.0 : flow;
}

// Mirrors applyCapped in brushCaps.ts.
float applyCapped(float current, float amount, float cap) {
  return max(current, min(current + amount, cap));
}

void main() {
  vec2 texel = 1.0 / uResolution;
  vec4 current = texture2D(uCurrentState, vUv);
  
  // 4-neighbor sample for sliding snow (up, down, left, right)
  vec4 top    = texture2D(uCurrentState, vUv + vec2(0.0, texel.y));
  vec4 bottom = texture2D(uCurrentState, vUv - vec2(0.0, texel.y));
  vec4 left   = texture2D(uCurrentState, vUv - vec2(texel.x, 0.0));
  vec4 right  = texture2D(uCurrentState, vUv + vec2(texel.x, 0.0));
  
  // Calculate distance in world space of the window lying flat
  vec2 worldXZ = vec2((vUv.x - 0.5) * 120.0, uCentreZ + (0.5 - vUv.y) * 120.0);
  float dist = length(worldXZ - uBrushPos.xy);
  float radius = uBrushPos.z;
  
  // Smooth Gaussian brush stamp
  float stamp = 1.0 - smoothstep(0.0, radius, dist);
  
  // Raised side-berm ring (mass displacement on trench edges)
  float bermRing = smoothstep(radius * 0.2, radius * 0.75, dist) * (1.0 - smoothstep(radius * 0.85, radius * 1.6, dist));
  
  float depression = current.r;
  float berm = current.g;
  float ice = current.b;
  float wetness = current.a;

  if (uBrushDepth >= 0.0) {
    // DIG / TRENCH / MELT MODE
    depression = applyCapped(depression, stamp * uBrushDepth * 0.45 * uFrameScale, uMaxDepression);
    berm = applyCapped(berm, bermRing * uBrushDepth * uBrushBerm * 0.55 * uFrameScale, uMaxBerm);
  } else {
    // BUILD HEIGHT / VORTEX MOUNTAIN MODE
    float buildHeight = -uBrushDepth;
    berm = applyCapped(berm, stamp * buildHeight * 0.6 * uFrameScale, uMaxBerm);
    depression = max(0.0, depression - stamp * buildHeight * 0.5 * uFrameScale);
  }

  ice = clamp(ice + stamp * uBrushIce * 0.6 * uFrameScale, 0.0, 1.0);
  wetness = clamp(wetness + stamp * uBrushWetness * 0.6 * uFrameScale, 0.0, 1.0);
  
  // Loose snow slides until it reaches an angle it can hold. Flows read only the
  // previous state, so what leaves one texel arrives exactly in the next.
  float holdable = ${(LOOSE_SNOW_SLOPE * TERRAIN_SIZE).toFixed(5)} * texel.x;
  float slideRate = min(${MAX_SLIDE_RATE.toFixed(2)}, ${MAX_SLIDE_RATE.toFixed(2)} * uFrameScale);
  berm += slideFlow(top, current, holdable, slideRate) - slideFlow(current, top, holdable, slideRate)
    + slideFlow(bottom, current, holdable, slideRate) - slideFlow(current, bottom, holdable, slideRate)
    + slideFlow(left, current, holdable, slideRate) - slideFlow(current, left, holdable, slideRate)
    + slideFlow(right, current, holdable, slideRate) - slideFlow(current, right, holdable, slideRate);
  berm = clamp(berm, 0.0, 1.0);

  // Wind refill and drying, saved up into steps a half float can hold.
  depression = max(0.0, depression - (depression * 0.15 + uWindDecay * 0.04) * uSurfaceSeconds);
  berm = max(0.0, berm - uWindDecay * ${RAISED_SNOW_DECAY_PER_SECOND.toFixed(3)} * uRaisedSeconds);
  wetness = max(0.0, wetness - uSurfaceSeconds * 0.08);

  gl_FragColor = vec4(depression, berm, ice, wetness);
}
`

const deformationVertexShader = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position, 1.0);
}
`

/** Moves the whole field by whole texels; whatever enters is untouched snow. */
const scrollFragmentShader = `
uniform sampler2D uCurrentState;
uniform float uShift; // In fractions of the window; positive is downhill
varying vec2 vUv;
void main() {
  vec2 from = vec2(vUv.x, vUv.y - uShift);
  gl_FragColor = from.y < 0.0 || from.y > 1.0 ? vec4(0.0) : texture2D(uCurrentState, from);
}
`

export class SnowDeformationBuffer {
  /** World z at the middle of the window. */
  public centreZ = 0
  private readonly scrollMaterial = new THREE.ShaderMaterial({
    vertexShader: deformationVertexShader,
    fragmentShader: scrollFragmentShader,
    uniforms: { uCurrentState: { value: null }, uShift: { value: 0 } },
  })
  private targetA: THREE.WebGLRenderTarget
  private targetB: THREE.WebGLRenderTarget
  private isA: boolean = true
  private readonly decay = createDecaySchedule()
  private simScene: THREE.Scene
  private simCamera: THREE.OrthographicCamera
  private simMaterial: THREE.ShaderMaterial
  private simMesh: THREE.Mesh

  constructor(resolution: number = 2048) {
    const options: THREE.RenderTargetOptions = {
      format: THREE.RGBAFormat,
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      wrapS: THREE.ClampToEdgeWrapping,
      wrapT: THREE.ClampToEdgeWrapping,
    }

    this.targetA = new THREE.WebGLRenderTarget(resolution, resolution, options)
    this.targetB = new THREE.WebGLRenderTarget(resolution, resolution, options)

    this.simScene = new THREE.Scene()
    this.simCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)

    this.simMaterial = new THREE.ShaderMaterial({
      vertexShader: deformationVertexShader,
      fragmentShader: deformationSimFragmentShader,
      uniforms: {
        uCurrentState: { value: null },
        uResolution: { value: new THREE.Vector2(resolution, resolution) },
        uBrushPos: { value: new THREE.Vector3(999, 999, 0.5) },
        uBrushDepth: { value: 0 },
        uBrushBerm: { value: 1.2 },
        uBrushIce: { value: 0.0 },
        uBrushWetness: { value: 0.0 },
        uMaxDepression: { value: 1 },
        uMaxBerm: { value: 1 },
        uWindDecay: { value: 0.15 },
        uSurfaceSeconds: { value: 0 },
        uRaisedSeconds: { value: 0 },
        uFrameScale: { value: 1.0 },
        uCentreZ: { value: 0 },
      },
    })

    this.simMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.simMaterial)
    this.simScene.add(this.simMesh)
  }

  public get texture(): THREE.Texture {
    return (this.isA ? this.targetA : this.targetB).texture
  }

  public update(
    renderer: THREE.WebGLRenderer,
    deltaTime: number,
    brush: RideableDeformationBrush,
    windDecay: number,
  ) {
    this.simMaterial.uniforms.uCentreZ.value = this.centreZ
    this.simMaterial.uniforms.uBrushPos.value.copy(brush.pos)
    this.simMaterial.uniforms.uBrushDepth.value = brush.depth
    this.simMaterial.uniforms.uBrushBerm.value = brush.berm
    this.simMaterial.uniforms.uBrushIce.value = brush.ice
    this.simMaterial.uniforms.uBrushWetness.value = brush.wetness
    this.simMaterial.uniforms.uMaxDepression.value = brush.maxDepression
    this.simMaterial.uniforms.uMaxBerm.value = brush.maxBerm
    this.simMaterial.uniforms.uWindDecay.value = windDecay
    stepDecaySchedule(this.decay, Math.min(deltaTime, 0.05))
    this.simMaterial.uniforms.uSurfaceSeconds.value = this.decay.surfaceSeconds
    this.simMaterial.uniforms.uRaisedSeconds.value = this.decay.raisedSeconds
    this.simMaterial.uniforms.uFrameScale.value = getReferenceFrameScale(deltaTime)

    this.runPass(renderer, this.simMaterial)
  }

  /** Slides the window along the run; mirrors RideableDeformationField.scrollTo. */
  public scrollTo(renderer: THREE.WebGLRenderer, centreZ: number): void {
    if (centreZ === this.centreZ) return
    this.scrollMaterial.uniforms.uShift.value = (centreZ - this.centreZ) / TERRAIN_SIZE
    this.centreZ = centreZ
    this.runPass(renderer, this.scrollMaterial)
  }

  private runPass(renderer: THREE.WebGLRenderer, material: THREE.ShaderMaterial): void {
    const readTarget = this.isA ? this.targetA : this.targetB
    const writeTarget = this.isA ? this.targetB : this.targetA
    material.uniforms.uCurrentState.value = readTarget.texture
    this.simMesh.material = material
    withPreservedRenderTarget(renderer, () => {
      renderer.setRenderTarget(writeTarget)
      renderer.render(this.simScene, this.simCamera)
    })
    this.isA = !this.isA
  }

  /** Height in metres at a world position. Stalls the GPU: tests only. */
  public readHeight(renderer: THREE.WebGLRenderer, x: number, z: number): number {
    const target = this.isA ? this.targetA : this.targetB
    const column = Math.floor((x / TERRAIN_SIZE + 0.5) * target.width)
    const row = Math.floor((0.5 - (z - this.centreZ) / TERRAIN_SIZE) * target.height)
    const texel = new Uint16Array(4)
    renderer.readRenderTargetPixels(target, column, row, 1, 1, texel)
    const [depression, berm, , wetness] = Array.from(texel, (half) => THREE.DataUtils.fromHalfFloat(half))
    return -depression * 1.2 + berm * (METRES_PER_BERM_UNIT + wetness * 1.4)
  }

  public dispose() {
    this.targetA.dispose()
    this.targetB.dispose()
    this.simMaterial.dispose()
    this.scrollMaterial.dispose()
    this.simMesh.geometry.dispose()
  }
}
