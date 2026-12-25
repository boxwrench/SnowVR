# SnowVR Shader and Terrain Reference

## Shared base heightfield

`src/snow/terrainMath.ts` evaluates the intended slope, transverse dune ridges, and sastrugi profile once into a 257 x 257 float grid over a 120 m square.

Texture coordinates map to world coordinates as:

```text
worldX = (u - 0.5) * 120
worldZ = (0.5 - v) * 120
```

Texture V therefore runs opposite world Z. The terrain vertex shader samples texel centers with nearest filtering so every mesh vertex receives exactly the corresponding heightfield value. CPU grounding interpolates the same grid using the same triangle diagonal as Three.js `PlaneGeometry`.

Spell-authored deformation is mirrored by `RideableDeformationField.ts` for
rider collision, aiming, and particle grounding. The board's ordinary carving
stamp remains visual-only to prevent the rider from sinking into its own
newly-created track.

## Deformation simulation

`SnowDeformationBuffer.ts` executes one fragment pass per frame over ping-pong 1024 x 1024 `RGBA16F` render targets.

While an immersive session is presenting, Three.js normally substitutes its
stereo XR camera for cameras supplied to `renderer.render`. Compute passes must
instead retain their orthographic simulation camera. SnowVR wraps every
offscreen pass with `withPreservedRenderTarget`, which temporarily disables XR
camera substitution and then restores the active headset target, cube face,
mipmap level, and previous XR-enabled state even if a pass throws.

| Channel | State |
| --- | --- |
| R | Depression depth |
| G | Berm or spire height |
| B | Ice compression |
| A | Wetness or slush |

The brush uses the same UV-to-world mapping as the heightfield. Stamp accumulation is scaled by `deltaTime * 72`, preserving the authored 72 Hz strength at 72, 80, 90, and 120 Hz. Sliding, wind refill, and drying are already elapsed-time based.

The rendered displacement is:

```text
bermScale = 1.8 + wetness * 1.4
deformHeight = (-depression * 1.2 + berm * bermScale) * displacementScale
```

The CPU rideable field uses the same brush accumulation and displacement
weights at terrain-grid resolution. It applies the same sliding rule ten times a
second, avoiding a render-target readback stall in the XR frame loop.

The wetness-dependent berm scale gives Hydro Stream taller sidewalls while
leaving dry Vortex Mountain displacement unchanged.

## Sliding snow

Between each pair of neighbouring cells, loose raised snow moves downhill when
the height difference exceeds what a 38 degree face can hold:

```text
excess = heightFrom - heightTo - tan(38 deg) * cellSize
flow   = min(berm * 0.25, rate * max(0, excess) / 1.8) * (1 - ice) * (1 - wetness)
```

Both cells read the previous state, so snow is neither created nor lost. `rate`
never exceeds 0.2, above which four neighbours could overshoot.

The state is 16-bit float, so a change smaller than about 0.0005 is rounded
away, and GPUs that round down lose a whole step instead. `decaySchedule.ts`
therefore saves up wind refill and drying and applies them in larger steps, and
flows below `MIN_SLIDE_FLOW` are skipped. Never apply a slow per-frame change
directly to this texture.

## Normals

The vertex shader passes the precomputed base slope. The fragment shader adds
the deformation slope from central differences one deformation texel (11.7 cm)
apart. Because V and world Z are inverted:

```text
negative world Z -> uv + (0, texel)
positive world Z -> uv - (0, texel)
```

## Sun shadows

`SnowShadowPass.ts` first flattens base terrain plus deformation into a
filterable 512 x 512 height texture, then steps from each texel toward the sun
with steps that lengthen from 0.35 m to about 58 m. Edges soften with distance
from the caster. `marchShadow` is the CPU reference used by the tests.

## Surface shading

`shadeSnow` in `snowLightingChunk.ts` combines warm sun, blue skylight, cavity
occlusion, and light passing through thin edges. `SnowMaterial.ts` adds:

- wind ripples and close-range grain;
- sparkle from random crystal facets, in cells that double in size with distance;
- GGX highlights and sky reflection on ice and wet snow;
- rock where the mountain itself is steep;
- the rider's long shadow.

Every pattern is a function of world position. Nothing may depend on screen
position: it would slide as the head turns and differ between the eyes.
