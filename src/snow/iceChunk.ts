/**
 * Glacier ice, shared by frozen ground and ice bridges so both read as the same
 * material. Every pattern is a function of world position only: anything tied
 * to the screen would slide as the head turns, and differ between the eyes.
 */
export const worldNoiseChunk = `
float hash21(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float valueNoise(vec2 p) {
  vec2 cell = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(cell), hash21(cell + vec2(1.0, 0.0)), f.x),
    mix(hash21(cell + vec2(0.0, 1.0)), hash21(cell + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
`

/** Needs `worldNoiseChunk` first. */
export const iceChunk = `
/** Straight cracks between irregular plates: near zero distance to a cell wall. */
float plateCracks(vec2 p, float width) {
  vec2 cell = floor(p);
  float nearest = 8.0;
  float second = 8.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 neighbour = cell + vec2(float(x), float(y));
      vec2 site = neighbour + vec2(hash21(neighbour), hash21(neighbour + 57.0));
      float d = distance(p, site);
      if (d < nearest) {
        second = nearest;
        nearest = d;
      } else {
        second = min(second, d);
      }
    }
  }
  return 1.0 - smoothstep(0.0, width, second - nearest);
}

float iceFractures(vec2 p) {
  // Cracks fade in and out along their length, so no plate is fully outlined.
  float broken = smoothstep(0.35, 0.65, valueNoise(p * 0.8 + 11.0));
  return max(plateCracks(p * 0.55, 0.05) * mix(0.35, 1.0, broken),
    plateCracks(p * 1.7 + 23.0, 0.07) * broken * 0.4);
}

/** Turquoise that deepens in patches, fractured white. */
vec3 iceAlbedo(vec2 ground, float viewDistance) {
  float depth = valueNoise(ground * 0.9 + 3.0);
  vec3 color = mix(vec3(0.02, 0.24, 0.42), vec3(0.10, 0.56, 0.72), depth);
  return mix(color, vec3(0.80, 0.95, 1.0),
    iceFractures(ground) * 0.75 * (1.0 - smoothstep(14.0, 40.0, viewDistance)));
}

/** Light held inside a glacier river: soft in the middle, a bright line at its rim, brightest in a groove. */
vec3 riverGlow(float river, float groove, float shaved) {
  float rim = smoothstep(0.02, 0.35, river) * (1.0 - smoothstep(0.35, 0.95, river));
  return (vec3(0.01, 0.11, 0.14) * river + vec3(0.12, 0.62, 0.66) * rim + vec3(0.04, 0.34, 0.36) * groove)
    * (1.0 - shaved * 0.8);
}

float D_GGX(float NdotH, float roughness) {
  float a = roughness * roughness;
  float a2 = a * a;
  float d = (NdotH * a2 - NdotH) * NdotH + 1.0;
  return a2 / (3.14159265 * d * d);
}
`
