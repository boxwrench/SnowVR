/** Metres of displacement for a deformation texel. Mirrors RideableDeformationField. */
export const deformationHeightChunk = `
float sampleDeformationHeight(vec4 deform) {
  // Wet displaced mass forms taller Hydro Stream halfpipe walls.
  return -deform.r * 1.2 + deform.g * (1.8 + deform.a * 1.4);
}
`
