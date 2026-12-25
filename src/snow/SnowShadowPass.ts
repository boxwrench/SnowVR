import * as THREE from 'three'
import { getSunDirection } from '../environment/atmosphereConfig'
import { withPreservedRenderTarget } from '../rendering/renderTargetState'
import { deformationHeightChunk } from './deformationHeightChunk'
import { getCourseHeight } from '../course/courseMap'
import { windowRow } from './snowWindow'
import { TERRAIN_HALF_SIZE, TERRAIN_SEGMENTS, TERRAIN_SIZE } from './terrainMath'

const MARCH_STEPS = 40
const FIRST_STEP = 0.35
/** Steps lengthen with distance, reaching about 58 m. */
const STEP_GROWTH = 1.14
/** Metres of lift that stops a surface shadowing itself. */
const BIAS = 0.05
/** Shadow edges soften in proportion to their distance from the caster. */
const PENUMBRA = 0.08

/**
 * Sunlight reaching a point of a heightfield, from 0 (shaded) to 1 (lit).
 * CPU reference for the shader below; keep the two in step.
 */
export function marchShadow(
  heightAt: (x: number, z: number) => number,
  x: number,
  z: number,
  sun: THREE.Vector3,
): number {
  const horizontal = Math.hypot(sun.x, sun.z)
  const slope = sun.y / horizontal
  const start = heightAt(x, z)
  let lit = 1
  let distance = FIRST_STEP
  for (let step = 0; step < MARCH_STEPS; step += 1) {
    const px = x + (sun.x / horizontal) * distance
    const pz = z + (sun.z / horizontal) * distance
    if (Math.max(Math.abs(px), Math.abs(pz)) > TERRAIN_HALF_SIZE) break
    const clearance = start + BIAS + slope * distance - heightAt(px, pz)
    lit = Math.min(lit, 0.5 + clearance / (PENUMBRA * distance))
    distance *= STEP_GROWTH
  }
  return THREE.MathUtils.smoothstep(lit, 0, 1)
}

const vertexShader = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position, 1.0);
}
`

/**
 * Flattens ground, props and deformation into one filterable height texture.
 * R is what casts a shadow and G is the ground that receives it. Heights are
 * relative to the window's centre, which keeps them small enough for half floats.
 */
const heightFragmentShader = `
uniform sampler2D uCourseMap;
uniform sampler2D uDeformationMap;
uniform vec2 uCourseSize;
uniform float uWindowRow;
uniform float uBaseHeight;
varying vec2 vUv;
${deformationHeightChunk}

// The course map is nearest-filtered: float textures are not reliably filterable.
vec2 baseHeight(vec2 uv) {
  vec2 grid = uv * ${TERRAIN_SEGMENTS.toFixed(1)};
  vec2 cell = min(floor(grid), ${(TERRAIN_SEGMENTS - 1).toFixed(1)});
  vec2 f = grid - cell;
  vec2 origin = (cell + vec2(0.0, uWindowRow) + 0.5) / uCourseSize;
  vec2 texel = 1.0 / uCourseSize;
  return mix(
    mix(texture2D(uCourseMap, origin).rb, texture2D(uCourseMap, origin + vec2(texel.x, 0.0)).rb, f.x),
    mix(texture2D(uCourseMap, origin + vec2(0.0, texel.y)).rb, texture2D(uCourseMap, origin + texel).rb, f.x),
    f.y
  );
}

void main() {
  vec2 base = baseHeight(vUv);
  float ground = base.x - uBaseHeight + sampleDeformationHeight(texture2D(uDeformationMap, vUv));
  gl_FragColor = vec4(ground + base.y, ground, 0.0, 1.0);
}
`

const shadowFragmentShader = `
uniform sampler2D uCombinedHeight;
uniform vec3 uSunDirection;
varying vec2 vUv;

void main() {
  float horizontal = length(uSunDirection.xz);
  float slope = uSunDirection.y / horizontal;
  // Plane UV V runs opposite world Z.
  vec2 sunUv = vec2(uSunDirection.x, -uSunDirection.z) / horizontal / ${TERRAIN_SIZE.toFixed(1)};
  float start = texture2D(uCombinedHeight, vUv).g;
  float lit = 1.0;
  float distance = ${FIRST_STEP.toFixed(3)};
  for (int i = 0; i < ${MARCH_STEPS}; i++) {
    vec2 uv = vUv + sunUv * distance;
    if (lit <= 0.0 || uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) break;
    float clearance = start + ${BIAS.toFixed(3)} + slope * distance - texture2D(uCombinedHeight, uv).r;
    lit = min(lit, 0.5 + clearance / (${PENUMBRA.toFixed(3)} * distance));
    distance *= ${STEP_GROWTH.toFixed(3)};
  }
  gl_FragColor = vec4(vec3(smoothstep(0.0, 1.0, lit)), 1.0);
}
`

/** Sun visibility across the patch, including every shape cut or raised in it. */
export class SnowShadowPass {
  private readonly heightTarget: THREE.WebGLRenderTarget
  private readonly shadowTarget: THREE.WebGLRenderTarget
  private readonly heightMaterial: THREE.ShaderMaterial
  private readonly shadowMaterial: THREE.ShaderMaterial
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private readonly quad: THREE.Mesh

  public constructor(courseMap: THREE.DataTexture, resolution = 512) {
    const options: THREE.RenderTargetOptions = {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
    }
    this.heightTarget = new THREE.WebGLRenderTarget(resolution, resolution, {
      ...options,
      type: THREE.HalfFloatType,
    })
    this.shadowTarget = new THREE.WebGLRenderTarget(resolution, resolution, options)
    this.heightMaterial = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader: heightFragmentShader,
      uniforms: {
        uCourseMap: { value: courseMap },
        uCourseSize: { value: new THREE.Vector2(courseMap.image.width, courseMap.image.height) },
        uDeformationMap: { value: null },
        uWindowRow: { value: 0 },
        uBaseHeight: { value: 0 },
      },
    })
    this.shadowMaterial = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader: shadowFragmentShader,
      uniforms: {
        uCombinedHeight: { value: this.heightTarget.texture },
        uSunDirection: { value: getSunDirection(new THREE.Vector3()) },
      },
    })
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.heightMaterial)
    this.quad.frustumCulled = false
    this.scene.add(this.quad)
  }

  public get texture(): THREE.Texture {
    return this.shadowTarget.texture
  }

  public render(renderer: THREE.WebGLRenderer, deformation: THREE.Texture, centreZ: number): void {
    this.heightMaterial.uniforms.uWindowRow.value = windowRow(centreZ)
    this.heightMaterial.uniforms.uBaseHeight.value = getCourseHeight(0, centreZ)
    this.heightMaterial.uniforms.uDeformationMap.value = deformation
    withPreservedRenderTarget(renderer, () => {
      this.quad.material = this.heightMaterial
      renderer.setRenderTarget(this.heightTarget)
      renderer.render(this.scene, this.camera)
      this.quad.material = this.shadowMaterial
      renderer.setRenderTarget(this.shadowTarget)
      renderer.render(this.scene, this.camera)
    })
  }

  public dispose(): void {
    this.heightTarget.dispose()
    this.shadowTarget.dispose()
    this.heightMaterial.dispose()
    this.shadowMaterial.dispose()
    this.quad.geometry.dispose()
  }
}
