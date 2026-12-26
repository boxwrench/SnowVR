/** Bare faces of the mountain. Needs `worldNoiseChunk` and `snowLightingChunk` first. */
export const rockChunk = `
/** Layered stone, turning to blue glacier where the chasm is cut. */
vec3 cliffAlbedo(vec3 world) {
  float strata = world.y * 0.9 + valueNoise(world.xz * 0.14) * 3.5;
  float band = valueNoise(vec2(strata * 1.4, 3.7));
  float seam = smoothstep(0.42, 0.5, abs(fract(strata * 0.42) - 0.5));
  float upright = valueNoise(vec2(dot(world.xz, vec2(0.83, 0.56)) * 1.7, world.y * 0.22));
  vec3 stone = mix(vec3(0.17, 0.145, 0.135), vec3(0.42, 0.35, 0.30), band * 0.65 + upright * 0.35);
  stone *= 1.0 - seam * 0.16;

  // Sandstone: broad stripes of orange, rust and purple, gently bent.
  float stripe = strata * 0.42;
  float shade = valueNoise(vec2(floor(stripe) * 7.3, 1.9));
  vec3 sandstone = mix(vec3(0.62, 0.20, 0.07), vec3(0.78, 0.38, 0.13), smoothstep(0.35, 0.65, shade));
  sandstone = mix(sandstone, vec3(0.36, 0.17, 0.44), step(0.72, fract(shade * 5.0 + 0.3)));
  sandstone *= (0.72 + upright * 0.4) * (1.0 - seam * 0.3);
  stone = mix(stone, sandstone, uDesert);

  float cold = valueNoise(vec2(dot(world.xz, vec2(0.9, 0.43)) * 0.8, world.y * 0.16));
  // Hanging curtains of ice: pale ribs, deep green hollows, darker toward the depths.
  vec2 hung = vec2(dot(world.xz, vec2(0.9, 0.43)), world.y * 0.35);
  float ribs = 1.0 - abs(valueNoise(hung * vec2(1.1, 0.5)) * 2.0 - 1.0);
  vec3 glacier = mix(vec3(0.01, 0.17, 0.24), vec3(0.16, 0.62, 0.62), cold * 0.55 + upright * 0.45);
  glacier = mix(glacier, vec3(0.72, 0.94, 0.95), pow(ribs, 5.0) * 0.6);
  glacier *= max(uGlacier, smoothstep(-58.0, -38.0, world.y)) * 0.75 + 0.25;
  return mix(stone, glacier, max(uGlacier, smoothstep(306.0, 316.0, world.z) * smoothstep(356.0, 346.0, world.z)));
}

/** Light thrown back by the snow all around, without which shaded cliffs go black. */
vec3 cliffBounce(vec3 albedo) {
  return albedo * uShadeColor * 0.55;
}
`
