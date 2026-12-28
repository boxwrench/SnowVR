import * as THREE from 'three'
import {
  DEEP_ICE_COLOR,
} from '../environment/atmosphereConfig'
import { LAB_UNIFORMS } from '../lab/snowLab'
import { iceChunk, worldNoiseChunk } from './iceChunk'
import { deformationHeightChunk } from './deformationHeightChunk'
import { rockChunk } from './rockChunk'
import { createSnowLightingUniforms, shareAir, snowLightingChunk } from './snowLightingChunk'

const snowVertexShader = `
#include <common>
#include <fog_pars_vertex>

uniform sampler2D uDeformationMap;
uniform sampler2D uCourseMap;
uniform sampler2D uCourseGradient;
uniform float uDisplacementScale;
uniform vec2 uCourseSize; // Columns and rows in the course map
uniform float uWindowRow; // Course row at the window's downhill edge
uniform float uTerrainWorldSize;

varying vec2 vUv;
varying vec3 vWorldPosition;
varying vec2 vBaseSlope;
varying vec2 vDriftPowder;

const float SEGMENTS = 256.0;

// Plane V and course rows both rise uphill.
vec2 courseUv(vec2 windowUv) {
  return (windowUv * SEGMENTS + vec2(0.0, uWindowRow) + 0.5) / uCourseSize;
}

${deformationHeightChunk}

void main() {
  // The mesh has one extra ring of cells, folded down into a skirt that hides
  // hairline cracks where the window meets the coarser ground.
  vec2 stretched = (uv * (SEGMENTS + 2.0) - 1.0) / SEGMENTS;
  vec2 windowUv = clamp(stretched, 0.0, 1.0);
  bool skirt = distance(stretched, windowUv) > 0.5 / SEGMENTS;
  vUv = windowUv;

  // R = depression, G = raised snow, B = ice, A = wetness
  vec4 deform = texture2D(uDeformationMap, windowUv);
  vec4 course = texture2D(uCourseMap, courseUv(windowUv));
  float naturalHeight = course.r - (skirt ? 2.0 : 0.0);
  vDriftPowder = course.ga;

  // Displace local Z (which maps to World Y when plane is rotated [-PI/2, 0, 0])
  vec3 displacedPosition = vec3((windowUv - 0.5) * uTerrainWorldSize, 0.0);
  displacedPosition.z += naturalHeight + sampleDeformationHeight(deform) * uDisplacementScale;
  vWorldPosition = (modelMatrix * vec4(displacedPosition, 1.0)).xyz;

  // Precomputed central differences of the base terrain, as a true slope.
  // Deformation slope is added per pixel in the fragment shader.
  float worldStep = uTerrainWorldSize / SEGMENTS;
  vBaseSlope = texture2D(uCourseGradient, courseUv(windowUv)).rg / (2.0 * worldStep);

  // fog_vertex reads this exact name; without it the program never links.
  vec4 mvPosition = modelViewMatrix * vec4(displacedPosition, 1.0);
  gl_Position = projectionMatrix * mvPosition;

  #include <fog_vertex>
}
`

const snowFragmentShader = `
#include <common>
#include <fog_pars_fragment>
${snowLightingChunk}
uniform sampler2D uDeformationMap;
uniform sampler2D uShadowMap;
uniform vec3 uRiderPosition;
uniform float uDisplacementScale;
uniform float uTerrainWorldSize;
uniform vec3 uDeepIceColor;
uniform float uGlintScale;
uniform float uGlintIntensity;
uniform float uGlints;
uniform float uDrift;
uniform float uGlow;
uniform float uTime;
uniform vec4 uMonster; // x, z of the shadow's tip, half width, strength

varying vec2 vUv;
varying vec3 vWorldPosition;
varying vec2 vBaseSlope;
varying vec2 vDriftPowder; // Metres of removable drift, and depth of loose powder, or below zero, glacier ice

${deformationHeightChunk}

const float DEFORMATION_TEXEL = 1.0 / 1024.0;
const vec2 WIND = vec2(0.9578, 0.2873);

// Every pattern below is a function of world position only. Anything tied to
// the screen would slide over the snow as the head turns, and would differ
// between the two eyes.
${worldNoiseChunk}
${iceChunk}
${rockChunk}
vec3 hash33(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}

/** One octave of sparkle: a random crystal facet per cell of a world grid. */
vec3 sparkleLayer(vec2 p, float level, vec3 H) {
  vec2 cell = floor(p);
  vec3 random = hash33(vec3(cell, level));
  vec3 facet = normalize(vec3(random.x - 0.5, 0.62, random.y - 0.5));
  vec2 offset = fract(p) - 0.5 - (random.zx - 0.5) * 0.4;
  float disc = smoothstep(0.32, 0.1, length(offset));
  float facing = dot(facet, H);
  float flash = disc * smoothstep(uGlints > 0.5 ? 0.988 : 0.9955, 0.9995, facing);
  if (uGlints < 0.5 || flash <= 0.0) return vec3(flash);
  // Most barely show and a few blaze. Some split the light, and run through the colours as the viewer moves.
  float luck = fract(random.z * 57.31);
  flash *= 0.3 + 5.0 * pow(luck, 6.0);
  float hue = random.x * 3.0 + (1.0 - facing) * 260.0;
  vec3 prism = 0.5 + 0.5 * cos(6.2831853 * (hue + vec3(0.0, 0.33, 0.67)));
  return flash * mix(vec3(1.0), mix(prism, vec3(1.0), 0.12) * 1.9, step(fract(random.y * 91.7), 0.6));
}

/** Loose snow streaming over the ground in long ribbons, in gusts, and the thin shadow along their edges. */
vec2 driftingSnow(vec2 ground, float viewDistance) {
  vec2 flow = vec2(dot(ground, WIND), dot(ground, vec2(-WIND.y, WIND.x)));
  float gust = smoothstep(0.35, 0.7, valueNoise(ground * 0.07 - WIND * uTime * 0.45));
  if (gust <= 0.0) return vec2(0.0);
  flow.y += (valueNoise(vec2(flow.x * 0.22 - uTime * 0.7, flow.y * 0.3)) - 0.5) * 2.4;
  float ribbons = valueNoise(vec2(flow.x * 0.32 - uTime * 2.1, flow.y * 2.6));
  float strands = valueNoise(vec2(flow.x * 0.8 - uTime * 5.6, flow.y * 7.5 + 9.0));
  strands = mix(strands, 0.5, smoothstep(12.0, 28.0, viewDistance));
  float depth = ribbons * 0.68 + strands * 0.42;
  float blown = smoothstep(0.52, 0.85, depth);
  float under = smoothstep(0.34, 0.54, depth) * (1.0 - blown);
  return vec2(blown, under) * gust * (1.0 - smoothstep(28.0, 48.0, viewDistance));
}

/** Sunlight left after crossing the snow between here and the sun: none through a hill, most through a thin crest. */
float sunThroughSnow(float here, vec2 baseSlope) {
  vec2 sunward = normalize(uSunDirection.xz);
  float climb = uSunDirection.y / length(uSunDirection.xz);
  float crossed = 0.0;
  for (int i = 1; i <= 4; i++) {
    float reach = float(i) * 0.4;
    vec2 at = vUv + vec2(sunward.x, -sunward.y) * reach / uTerrainWorldSize;
    float there = sampleDeformationHeight(texture2D(uDeformationMap, at)) * uDisplacementScale - dot(baseSlope, sunward) * reach;
    crossed += clamp((there - here * uDisplacementScale - climb * reach) * 1.1, 0.0, 1.0) * 0.4;
  }
  // Eased in from nothing, so the glow has no edge of its own.
  return exp(-crossed * 2.4) * (1.0 - exp(-crossed * 9.0));
}

/** Long shadow of the standing rider, treated as a rounded post. */
float riderShadow(vec3 position) {
  vec2 sunward = normalize(uSunDirection.xz);
  vec2 fromRider = position.xz - uRiderPosition.xz;
  float behind = -dot(fromRider, sunward);
  // Height at which this point's sun ray passes the rider.
  float rayHeight = position.y - uRiderPosition.y
    + behind * uSunDirection.y / length(uSunDirection.xz);
  float across = abs(dot(fromRider, vec2(-sunward.y, sunward.x)));
  float softness = 0.03 + max(0.0, behind) * 0.035;
  // Board and feet, then body, then a narrower head.
  float halfWidth = mix(0.36, 0.24, smoothstep(0.9, 1.3, rayHeight));
  float covered = (1.0 - smoothstep(halfWidth - softness, halfWidth + softness, across))
    * smoothstep(-0.15, 0.05, rayHeight)
    * (1.0 - smoothstep(1.6 - softness, 1.72 + softness, rayHeight))
    * smoothstep(-0.3, 0.1, behind);
  return 1.0 - covered;
}

/** Shadow of the snow monster creeping past the rider: a crown of ice, and in w the light of its eyes. */
vec2 monsterShadow(vec2 ground) {
  vec2 p = vec2(ground.x - uMonster.x, uMonster.y - ground.y) / uMonster.z;
  float across = abs(p.x);
  float down = p.y / 1.25;
  float crown = 0.42 * (1.0 - 2.0 * abs(fract(p.x * 1.9 + 0.5) - 0.5)) * (1.0 - across * 0.4);
  float dome = 0.6 * across * across + 0.42 - crown;
  float covered = smoothstep(-0.03, 0.05, down - dome) * (1.0 - smoothstep(0.95, 1.12, across));
  covered *= 1.0 - smoothstep(1.4, 3.6, down);
  vec2 eye = vec2(across - 0.36, down - 0.95 + (across - 0.36) * 0.55);
  float lit = 1.0 - smoothstep(0.75, 1.0, length(eye / vec2(0.2, 0.1)));
  return vec2(covered * (1.0 - lit), lit * covered) * uMonster.w;
}

void main() {
  vec3 toViewer = cameraPosition - vWorldPosition;
  float viewDistance = length(toViewer);
  vec3 V = toViewer / viewDistance;
  vec3 L = uSunDirection;
  vec2 ground = vWorldPosition.xz;

  // ─── SHAPE: deformation slope per pixel, not per 0.47 m mesh cell ───
  vec4 deform = texture2D(uDeformationMap, vUv);
  vec2 du = vec2(DEFORMATION_TEXEL, 0.0);
  float center = sampleDeformationHeight(deform);
  // Plane UV V runs opposite world Z.
  float west = sampleDeformationHeight(texture2D(uDeformationMap, vUv - du.xy));
  float east = sampleDeformationHeight(texture2D(uDeformationMap, vUv + du.xy));
  float north = sampleDeformationHeight(texture2D(uDeformationMap, vUv + du.yx));
  float south = sampleDeformationHeight(texture2D(uDeformationMap, vUv - du.yx));
  float texelSize = uTerrainWorldSize * DEFORMATION_TEXEL;
  vec2 slope = vBaseSlope
    + vec2(west - east, north - south) * uDisplacementScale / (2.0 * texelSize);
  vec3 shapeNormal = normalize(vec3(slope.x, 1.0, slope.y));

  // A river of glacier ice, the grooves carved in it, and shavings heaped beside them.
  float river = max(0.0, -vDriftPowder.y);
  float groove = river * clamp(-deform.b * 1.5, 0.0, 1.0);
  float shaved = smoothstep(0.04, 0.35, deform.g);
  float ice = max(max(0.0, deform.b), river * (1.0 - groove) * (1.0 - shaved)); // Below zero is packed snow
  float wetness = deform.a;
  float loose = (1.0 - ice) * (1.0 - wetness);
  float disturbed = clamp((abs(center) - 0.02) * 12.0, 0.0, 1.0);

  // ─── WIND RIPPLES: crests across the wind, bent so they never run straight ───
  float drift = valueNoise(ground * 0.35);
  float phase = 6.2831853 / 0.35
    * (dot(ground, WIND) + (drift - 0.5) * 1.6 + valueNoise(ground * 1.3) * 0.22);
  float ripplePatch = smoothstep(0.3, 0.75, valueNoise(ground * 0.12 + 7.0));
  float rippleFade = (1.0 - smoothstep(22.0, 45.0, viewDistance))
    * (1.0 - smoothstep(0.7, 2.0, fwidth(phase)));
  float ripple = cos(phase) + 0.35 * cos(phase * 2.0 + 0.8);
  slope += WIND * ripple * 0.06 * ripplePatch * rippleFade * loose * (1.0 - disturbed);

  // ─── GRAIN: clumped powder close to the viewer ───
  float grainFade = (1.0 - smoothstep(4.0, 12.0, viewDistance)) * loose;
  if (grainFade > 0.0) {
    vec2 grain = ground * 26.0;
    float g = valueNoise(grain) + 0.5 * valueNoise(grain * 2.3);
    float gx = valueNoise(grain + vec2(0.5, 0.0)) + 0.5 * valueNoise(grain * 2.3 + vec2(1.15, 0.0));
    float gz = valueNoise(grain + vec2(0.0, 0.5)) + 0.5 * valueNoise(grain * 2.3 + vec2(0.0, 1.15));
    slope += vec2(g - gx, g - gz) * (0.2 + 0.35 * disturbed) * grainFade;
  }
  vec3 surfaceNormal = normalize(vec3(slope.x, 1.0, slope.y));

  // ─── LIGHT ───
  // Thin, freshly broken edges let the sun through.
  float convex = clamp((4.0 * center - west - east - north - south) * 5.0, 0.0, 1.0);
  float rim = pow(1.0 - max(0.0, dot(shapeNormal, V)), 4.0);
  float thinness = clamp(convex + deform.g * 0.35 + rim * 0.45, 0.0, 1.0);
  float cavity = 1.0 - clamp(deform.r * 0.45, 0.0, 0.4);
  // The far ground carries no cast shadows, so fade ours out toward the seam.
  vec2 toEdge = min(vUv, 1.0 - vUv);
  float shadow = mix(1.0, texture2D(uShadowMap, vUv).r, smoothstep(0.0, 0.05, min(toEdge.x, toEdge.y)));
  shadow *= riderShadow(vWorldPosition);
  vec2 monster = uMonster.w > 0.0 ? monsterShadow(ground) * smoothstep(0.55, 0.85, shapeNormal.y) : vec2(0.0);
  shadow *= 1.0 - (monster.x + monster.y) * 0.92;

  vec3 albedo = vec3(0.93, 0.95, 0.98);
  float iceBody = smoothstep(0.35, 0.85, ice);
  if (ice > 0.02) {
    albedo = mix(albedo, iceAlbedo(ground, viewDistance), iceBody);
  }
  if (groove > 0.0) {
    // Scored by the board: fine lines running down the river, over soft cloudy patches.
    float scored = valueNoise(vec2(ground.x * 11.0, ground.y * 0.55)) * 0.6 + valueNoise(vec2(ground.x * 27.0, ground.y * 1.1)) * 0.4;
    scored = mix(0.5, scored, 1.0 - smoothstep(10.0, 38.0, viewDistance)) + 0.5 * (drift - 0.5);
    albedo = mix(albedo, mix(vec3(0.22, 0.78, 0.86), vec3(0.72, 1.0, 1.0), smoothstep(0.25, 0.75, scored)), groove * 0.85 * (1.0 - shaved));
  }
  albedo = mix(albedo, uDeepIceColor * 0.9, wetness * 0.45);
  // Rock shows only where the mountain itself is steep, never on snow a power raised.
  float baseSteepness = 1.0 - 1.0 / sqrt(1.0 + dot(vBaseSlope, vBaseSlope));
  float cliff = smoothstep(0.22, 0.42, baseSteepness) * (1.0 - smoothstep(0.05, 0.4, vDriftPowder.x));
  if (cliff > 0.0) albedo = mix(albedo, cliffAlbedo(vWorldPosition), cliff);

  vec3 color = shadeSnow(albedo, surfaceNormal, L, V, shadow, cavity, thinness);

  if (uGlow > 0.5 && disturbed > 0.0) {
    // Snow takes the red out of light on its way through, so what soaks into the shade is blue.
    float shade = (1.0 - shadow * clamp(dot(shapeNormal, L) * 3.0, 0.0, 1.0)) * disturbed * loose * (1.0 - cliff);
    float wall = 1.0 - smoothstep(0.75, 0.98, shapeNormal.y);
    color *= mix(vec3(1.0), vec3(0.78, 0.92, 1.18), shade * (0.35 + 0.65 * wall));
    color += vec3(0.07, 0.23, 0.42) * sunThroughSnow(center, vBaseSlope) * shade * (0.45 + 0.55 * wall);
  }

  color += cliffBounce(albedo) * cliff;
  if (river > 0.0) color += riverGlow(river, groove, shaved);

  // ─── GLOSS: ice and wet snow mirror the sun and the sky ───
  vec3 H = normalize(L + V);
  float gloss = max(ice, wetness * 0.8);
  vec3 glossNormal = normalize(mix(surfaceNormal, shapeNormal, gloss));
  float fresnel = 0.04 + 0.96 * pow(1.0 - max(0.0, dot(glossNormal, V)), 5.0);
  // Held back on ice so its colour survives the low angles it is ridden at.
  color = mix(color, uShadeColor * 0.75, gloss * min(0.35, fresnel * 0.7));
  float highlight = D_GGX(max(0.0, dot(glossNormal, H)), mix(0.6, 0.16, gloss));
  color += uSunColor * min(4.0, highlight * mix(0.02, 0.12, gloss)) * shadow * max(0.0, dot(shapeNormal, L));

  // ─── SPARKLE: facets that mirror the sun to this exact viewpoint ───
  float sparkleFade = 1.0 - smoothstep(15.0, 30.0, viewDistance);
  if (sparkleFade > 0.0) {
    // Cells double in size with distance so sparkles stay about a pixel wide.
    float detail = max(0.0, log2(viewDistance * 0.55));
    float level = floor(detail);
    vec2 fine = ground * uGlintScale * exp2(-level);
    vec3 sparkle = mix(
      sparkleLayer(fine, level, H),
      sparkleLayer(fine * 0.5, level + 1.0, H),
      fract(detail)
    );
    vec3 light = uSunColor * sparkle * uGlintIntensity * 2.0 * sparkleFade * shadow * (1.0 - gloss);
    // Colour added to sunlit snow would only be more white, so a rainbow glint takes its place.
    if (uGlints > 0.5) color *= 1.0 - min(1.0, max(light.r, max(light.g, light.b)));
    color += light;
  }

  if (uDrift > 0.5 && viewDistance < 48.0) {
    // Drawn from above, so it would smear down a steep side.
    vec2 blown = driftingSnow(ground, viewDistance) * smoothstep(0.6, 0.85, shapeNormal.y);
    color *= 1.0 - blown.y * vec3(0.30, 0.24, 0.14) * shadow;
    color = mix(color, uShadeColor * 0.5 + uSunColor * mix(0.25, 1.25, shadow), blown.x * 0.65);
  }

  color = mix(color, color * vec3(0.5, 0.42, 0.74), monster.x) + vec3(0.0, 0.42, 0.62) * monster.y;
  gl_FragColor = vec4(color, 1.0);

  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`

/** The snow monster's shadow: x and z of its tip, half its width, and how dark it is. */
export const MONSTER_SHADOW = { value: new THREE.Vector4(0, -1000, 8, 0) }

export function createSnowMaterial(
  courseMap: THREE.DataTexture,
  courseGradient: THREE.DataTexture,
  terrainWorldSize: number,
): THREE.ShaderMaterial {
  const material = new THREE.ShaderMaterial({
    vertexShader: snowVertexShader,
    fragmentShader: snowFragmentShader,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      createSnowLightingUniforms(),
      {
        uDeformationMap: { value: null },
        uShadowMap: { value: null },
        uRiderPosition: { value: new THREE.Vector3(0, -1000, 0) },
        uCourseMap: { value: null },
        uCourseGradient: { value: null },
        uDisplacementScale: { value: 1.0 },
        uCourseSize: { value: new THREE.Vector2(courseMap.image.width, courseMap.image.height) },
        uWindowRow: { value: 0 },
        uTerrainWorldSize: { value: terrainWorldSize },
        uDeepIceColor: { value: new THREE.Color(DEEP_ICE_COLOR) },
        uGlintScale: { value: 85.0 },
        uGlintIntensity: { value: 2.5 },
        uTime: { value: 0 },
        uMonster: { value: null },
      },
    ]),
    // Opts the terrain into scene fog. Without this the USE_FOG define is
    // never set and the fog chunks compile to nothing.
    fog: true,
    side: THREE.DoubleSide,
  })

  // UniformsUtils.merge deep-clones uniform values, so the caller's texture is
  // attached after the merge to guarantee identity.
  material.uniforms.uCourseMap.value = courseMap
  material.uniforms.uCourseGradient.value = courseGradient
  material.uniforms.uMonster = MONSTER_SHADOW
  material.uniforms.uGlints = LAB_UNIFORMS.glints
  material.uniforms.uDrift = LAB_UNIFORMS.drift
  material.uniforms.uGlow = LAB_UNIFORMS.glow

  return shareAir(material)
}
