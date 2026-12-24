# Stage 1: Real Snow Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the snow visible again, then make it look and move like real snow in low sunlight.

**Architecture:** Keep the 120 m heightfield patch and its GPU/CPU deformation stores. Add a shared snow-lighting shader chunk, a heightfield shadow pass, sliding snow in both stores, distant ground and peaks, and a pooled powder spray. A real-browser test guards against shader failures.

**Tech Stack:** React 19, Three.js 0.165, React Three Fiber 9, `@react-three/xr` 6.6, Vite 6, Vitest 3, Playwright (new, dev only).

**Spec:** `docs/superpowers/specs/2026-12-24-snow-powers-design.md`

## Global Constraints

- 72 fps on Quest 3, p95 frame time below 13.5 ms.
- Sun 15–20 degrees above the horizon, ahead and to one side of downhill (+Z).
- Sunlit snow stays short of pure white.
- Camera keeps a level horizon and never rolls or shakes.
- No per-frame allocations.
- Do not reduce the 1024² deformation texture or the 256² terrain mesh.
- Imports are extensionless; no two modules may differ only by case.
- Stage files by explicit path. Never `git add -A`. Do not push: pushing `main` deploys.
- Never report a visual step as passed unless the image was opened and looked at.

## Findings this plan relies on

Each was isolated by comparing variants in a scratch copy.

| Symptom | Cause |
|---|---|
| Snow invisible | `fog_vertex` reads undeclared `mvPosition`; the program never links |
| Spikes beside the rider | Board carving builds berms up to 1.8 m, narrower than the 0.47 m mesh can show |
| Circle on the snow | Edge of the screen-centre LOD zone |
| White wall behind the hill | `<Sky>` blown out to white; the blue above it is the mountain ring, too close |

`origin/agent/optimized-penguin-v02` holds a better penguin, darker exposure and a
moved XR panel, plus a temporary diagnostic. `origin/fix/deformation-suspension-desync`
holds a needed fix. Neither is merged.

## Review Focus

1. Window loses focus while a cast key is held: casting must stop. (Task 1)
2. WebGL context is lost and restored: visible and rideable snow must both reset, not disagree. (Task 6)
3. Frame rate drops to 20 fps: sliding snow must not oscillate or create snow. (Task 6)
4. The run loops 80 m: spray must not streak across the scene. (Task 7)
5. Two eyes in VR: sparkle and grain must be anchored to the world, not the screen. (Task 4)

## File Structure

| File | Responsibility |
|---|---|
| `tests/browser/smoke.mjs` | Loads the built game, fails on errors, captures views |
| `src/snow/brushCaps.ts` | Board-carve limits and placement |
| `src/snow/snowLightingChunk.ts` | GLSL lighting shared by near and far snow |
| `src/snow/SnowShadowPass.ts` | Marches the heightfield toward the sun |
| `src/snow/slide.ts` | CPU sliding snow and shared constants |
| `src/environment/SkyDome.tsx` | Sky gradient and sun glow |
| `src/environment/farTerrain.ts`, `FarTerrain.tsx` | Ground beyond the patch |
| `src/environment/sprayPool.ts`, `SnowSpray.tsx` | Powder particles |
| `src/ui/testHook.ts` | `?dev=1` snow sampling for the browser test |

---

### Task 1: Working baseline and a test that would have caught the bug

**Files:**
- Create: `tests/browser/smoke.mjs`
- Modify: `src/snow/SnowMaterial.ts`, `src/snow/SnowTerrain.tsx`, `src/App.tsx`, `src/xr/inputState.ts`, `src/xr/inputState.test.ts`, `index.html`, `package.json`, `.github/workflows/deploy.yml`
- Delete: `docs/DEBUG-HANDOFF.md` (arrives with the merge; it says to delete it when finished)

**Interfaces:**
- Produces: `isCastingCode(code: string): boolean`; `updateCastingKeys(keys: Set<string>, code: string, pressed: boolean): boolean`, now taking `KeyboardEvent.code`; `npm run test:browser`; `data-casting="true|false"` on `.app-container`.

- [ ] **Step 1: Create the branch.** From `main`, `git switch -c feat/real-snow`. Commit the spec and this plan. Merge `origin/agent/optimized-penguin-v02`, then `origin/fix/deformation-suspension-desync`. In the `SnowTerrain.tsx` conflict keep the shared idle gate and drop every line marked `TEMP DIAGNOSTIC`, including `diagAccum` and `diagFull`. Delete the handoff file.

- [ ] **Step 2: Write the browser test.** Add dev dependency `playwright` and script `"test:browser": "node tests/browser/smoke.mjs"`. It serves `dist` with Vite preview on a free port, blocks `fonts.googleapis.com` and `fonts.gstatic.com`, and runs these pages in parallel in one browser:

| Page | Action | Assertion |
|---|---|---|
| `start` | wait 3 s | canvas exists |
| `ride` | hold W for 3 s | canvas exists |
| `cast` | hold E for 1 s, then dispatch window `blur` | `data-casting` is `true`, then `false` |

Every page fails on any `pageerror` or `console.error`. Screenshots go to `.review-tmp/stage1/<page>.png` (already gitignored). Use SwiftShader by default and `--use-angle=vulkan` when `SNOWVR_GPU=1`. Always close the browser and server, including on failure. Target under one minute.

- [ ] **Step 3: Run it.** `npm run build && npm run test:browser`. Expected: FAIL with `'mvPosition' : undeclared identifier`, and `cast` fails because `data-casting` never becomes true.

- [ ] **Step 4: Correct the key unit test** to use real codes:

```ts
expect(updateCastingKeys(keys, 'ShiftLeft', true)).toBe(true)
expect(updateCastingKeys(keys, 'KeyE', true)).toBe(true)
expect(updateCastingKeys(keys, 'ShiftLeft', false)).toBe(true)
expect(updateCastingKeys(keys, 'KeyE', false)).toBe(false)
expect(updateCastingKeys(keys, 'KeyW', true)).toBe(false)
```

- [ ] **Step 5: Fix the causes.** In the snow vertex shader declare `vec4 mvPosition = modelViewMatrix * vec4(displacedPosition, 1.0);` and derive `clipPos` from it. Make the cast set `KeyE`, `ShiftLeft`, `ShiftRight`. In `App.tsx`, clear mouse and key casting on window `blur`, and add `data-casting`. Add an inline SVG favicon to stop the 404.

- [ ] **Step 6: Run everything.** `npm run validate && npm run test:browser`. Expected: PASS. Open all three screenshots and confirm snow and a trail are visible.

- [ ] **Step 7: Guard deployment.** After the validate step in `deploy.yml`, add `npx playwright install --with-deps chromium` and `npm run test:browser`.

- [ ] **Step 8: Commit** `fix(snow): make the snow render and test it in a real browser`.

### Task 2: A board trail instead of spikes

**Files:**
- Create: `src/snow/brushCaps.ts`, `src/snow/brushCaps.test.ts`
- Modify: `src/snow/SnowDeformationBuffer.ts`, `src/snow/SnowTerrain.tsx`, `src/snow/RideableDeformationField.ts`, `src/xr/SnowSurferController.tsx`, `src/App.tsx`

**Interfaces:**
- Produces: `BrushState` and `RideableDeformationBrush` gain `maxDepression: number` and `maxBerm: number`; `applyCapped(current: number, amount: number, cap: number): number`; `CARVE_MAX_DEPRESSION = 0.2`, `CARVE_MAX_BERM = 0.15`, `CARVE_MIN_RADIUS = 0.9`, `CARVE_TRAIL_OFFSET = 1.1`. Task 6 passes the whole brush to `SnowDeformationBuffer.update(renderer, deltaTime, brush, windDecay)`.

- [ ] **Step 1: Write failing tests.**

```ts
expect(applyCapped(0, 0.5, 0.2)).toBe(0.2)     // stops at the cap
expect(applyCapped(0.1, 0.05, 0.2)).toBeCloseTo(0.15)
expect(applyCapped(0.8, 0.5, 0.2)).toBe(0.8)   // never erases a spell's shape
```

Add a field test: a brush with `depth: 1, berm: 1, maxBerm: 0.15, maxDepression: 0.2`, stamped for 72 frames, changes height by no more than 0.28 m anywhere sampled.

- [ ] **Step 2: Run** `npx vitest run src/snow`. Expected: FAIL.
- [ ] **Step 3: Implement.** `applyCapped` is `max(current, min(current + amount, cap))`. Mirror it in the GLSL simulation with `uMaxDepression` and `uMaxBerm`. Spells use caps of 1. Board carving uses the constants, a radius of at least `CARVE_MIN_RADIUS`, and a stamp centred `CARVE_TRAIL_OFFSET` metres behind the rider along the heading.
- [ ] **Step 4: Run** `npm run validate && npm run test:browser`. Expected: PASS. In `ride.png`, confirm a shallow trail and a fully visible penguin.
- [ ] **Step 5: Commit** `fix(snow): cap board carving so trails stop forming spikes`.

### Task 3: Low sun, sky and real distance

**Files:**
- Create: `src/environment/SkyDome.tsx`, `src/environment/farTerrain.ts`, `src/environment/farTerrain.test.ts`, `src/environment/FarTerrain.tsx`, `src/snow/snowLightingChunk.ts`
- Modify: `src/environment/atmosphereConfig.ts`, `src/environment/atmosphereConfig.test.ts`, `src/environment/Atmosphere.tsx`, `src/environment/DistantMountains.tsx`, `src/snow/SnowMaterial.ts`, `src/App.tsx`

**Interfaces:**
- Produces:
  - `SUN_ELEVATION_DEGREES = 18`, `SUN_AZIMUTH_DEGREES = 35` (from +Z toward +X); `SUN_POSITION` derived from them.
  - Starting colours: `SUN_COLOR '#ffd9ae'`, `HORIZON_COLOR '#c9d6e2'`, `ZENITH_COLOR '#2f5f96'`, `SHADE_COLOR '#7fa3d6'`. `FOG_NEAR 60`, `FOG_FAR 700`. Colours may be tuned by eye.
  - `snowLightingChunk`, GLSL defining `vec3 shadeSnow(vec3 albedo, vec3 N, vec3 L, vec3 V, float shadow, float cavity, float thinness)`.
  - `createFarTerrainGeometry(): THREE.BufferGeometry`.

- [ ] **Step 1: Write failing tests.** Sun elevation is 15–20 degrees and `z > |x|`. `FOG_FAR` is below the nearest peak ring's radius plus 200. Replace the old assertion that fog ends inside the patch, since ground now continues past it. For far terrain: no vertex lies inside half-size 59 m; the outermost half-size is 480 m; there are at most 11,000 vertices; and vertices at half-size 60 match `getTerrainHeight` within 0.05 m.
- [ ] **Step 2: Run** `npx vitest run src/environment`. Expected: FAIL.
- [ ] **Step 3: Build the far terrain.** Use square rings of 512 vertices, growing geometrically from half-size 60 to 480 m, with heights from `evaluateTerrainProfile`. Add one inner ring at 59 m, lowered 0.3 m, to hide cracks.
- [ ] **Step 4: Build the light.** Replace drei's `Sky` with a tone-mapped dome: horizon to zenith gradient plus a warm glow around the sun. Draw it behind everything. `shadeSnow` combines warm sun (multiplied by `shadow`), blue `SHADE_COLOR` ambient, `cavity` on all light, and backlit glow scaled by `thinness`. Near and far snow both use it, passing `shadow = 1.0` for now. Replace `ambientLight` with a hemisphere light so the backlit penguin stays readable.
- [ ] **Step 5: Rebuild the peaks** as two sunlit rings at 520 m and 760 m using surface normals, with bases below the far ground. Set camera `far` to 2500.
- [ ] **Step 6: Add a contrast check** to `ride` in the browser test, over the snow in the lower half of the image: 95th percentile luminance at most 245, and a 5th-to-95th percentile spread of at least 50.
- [ ] **Step 7: Run** `npm run validate && npm run test:browser`. Expected: PASS. Look at `start` and `ride`: separate peaks, no white wall, no visible seam at the patch edge.
- [ ] **Step 8: Commit** `feat(env): low sun, new sky, distant ground and lit peaks`.

### Task 4: Snow surface up close

**Files:**
- Modify: `src/snow/SnowMaterial.ts`, `src/snow/SnowMaterial.test.ts`

**Interfaces:**
- Consumes: `shadeSnow` from Task 3.
- Produces: fragment-stage `surfaceNormal`, used by Task 5; `uLodCenter` and `uLodRadius` no longer exist.

- [ ] **Step 1: Write failing tests.** `uLodCenter` and `uLodRadius` are undefined. The fragment shader does not contain `gl_FragCoord` or `vClipPos`, and does contain `uDeformationMap`.
- [ ] **Step 2: Run** `npx vitest run src/snow/SnowMaterial.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Remove the screen-centre tiers. Fade detail by distance from the viewer: grain gone by 12 m, ripples by 45 m, sparkle by 30 m.
  - Compute normals per pixel by adding deformation differences, sampled one 1024² texel apart, to the interpolated base gradient.
  - Ripples: world-space, about 0.35 m wavelength, stretched across the wind direction `(1.0, 0.3)`, bent by low-frequency noise so they never form straight lines.
  - Sparkle: each world cell gets a random facet normal and lights when that facet reflects the sun to the viewer. Remove the old screen-independent threshold glints.
  - Pass `thinness` from raised snow and convex curvature.
- [ ] **Step 4: Run** `npm run validate && npm run test:browser`. Expected: PASS. In the images: no circle, no stripes, visible grain near the board.
- [ ] **Step 5: Commit** `feat(snow): world-anchored grain, ripples, sparkle and ridge glow`.

### Task 5: Long blue shadows

**Files:**
- Create: `src/snow/SnowShadowPass.ts`, `src/snow/SnowShadowPass.test.ts`
- Modify: `src/snow/SnowTerrain.tsx`, `src/snow/SnowMaterial.ts`

**Interfaces:**
- Produces: `class SnowShadowPass { constructor(heightMap: THREE.Texture, resolution = 512); get texture(): THREE.Texture; render(renderer: THREE.WebGLRenderer, deformation: THREE.Texture): void; dispose(): void }`; `uShadowMap` on the snow material; `marchShadow(heightAt: (x: number, z: number) => number, x: number, z: number, sun: THREE.Vector3): number`, a CPU reference for tests.

- [ ] **Step 1: Write failing tests** with an 18-degree sun and a 5 m wall. A point 10 m behind the wall returns less than 0.1. A point 25 m behind returns more than 0.9 (the shadow ends near 15.4 m). Flat ground returns 1.
- [ ] **Step 2: Run** `npx vitest run src/snow/SnowShadowPass.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement the march** in both TypeScript and GLSL:

```
lit = 1; t = 0.35
repeat 40 times:
  p = start + sunXZ * t
  stop if p is outside the patch
  clearance = startHeight + 0.05 + sunSlope * t - height(p)
  lit = min(lit, 0.5 + clearance / (0.08 * t))   // softer with distance
  t *= 1.14                                      // reaches about 58 m
return smoothstep(0, 1, clamp(lit, 0, 1))
```

Here `sunXZ` is the unit horizontal direction and `sunSlope = tan(18°)`. Render with `withPreservedRenderTarget`, as the simulation does.

- [ ] **Step 4: Wire it in.** Render once after mounting, then on every second frame while `stepDeformationActivity` reports activity, and once more when it settles. The snow material reads `uShadowMap` for `shadow`.
- [ ] **Step 5: Run** `npm run validate && npm run test:browser`. Expected: PASS. In `ride`, ridges cast blue shadows without speckling on open slopes.
- [ ] **Step 6: Commit** `feat(snow): soft terrain shadows that follow deformation`.

### Task 6: Snow that slides

**Files:**
- Create: `src/snow/slide.ts`, `src/snow/slide.test.ts`, `src/ui/testHook.ts`
- Modify: `src/snow/SnowDeformationBuffer.ts`, `src/snow/RideableDeformationField.ts`, `src/snow/RideableDeformationField.test.ts`, `src/snow/SnowTerrain.tsx`, `tests/browser/smoke.mjs`

**Interfaces:**
- Produces: `LOOSE_SNOW_SLOPE = Math.tan(38 * Math.PI / 180)`; `slideStep(field: SlideField, cellSize: number, rate: number): void`, where `SlideField` holds `depression`, `berm`, `ice`, `wetness`, `scratch` as `Float32Array` and `resolution: number`; `RideableDeformationField.clear(): void`; `window.__snowvr.sampleSnow(x: number, z: number): { gpu: number; cpu: number }` in metres, only with `?dev=1`.

- [ ] **Step 1: Write failing tests.** For a 1.8 m dry block with vertical sides on a 65² grid at 0.47 m:
  - after 200 steps the total raised snow is within 0.1% of the start;
  - after 200 steps no neighbouring slope exceeds `LOOSE_SNOW_SLOPE * 1.05`;
  - with `ice = 1` everywhere the block is unchanged;
  - at the largest allowed rate, no value goes below 0 or above its starting maximum.

  For the field, `clear()` returns the height to `getTerrainHeight` and ice to 0.

- [ ] **Step 2: Run** `npx vitest run src/snow`. Expected: FAIL.
- [ ] **Step 3: Implement the slide** in TypeScript and GLSL. For each cell and its four neighbours, using deformation height `h`:

```
flow(src, dst) = min(berm[src] * 0.25,
                     rate * max(0, h[src] - h[dst] - LOOSE_SNOW_SLOPE * cellSize) / 1.8)
                 * (1 - ice[src]) * (1 - wetness[src])
berm[c] += sum(flow(n, c)) - sum(flow(c, n))
```

Read only from the previous state so that flows match exactly. Clamp `rate` to 0.2. This replaces the GPU's existing berm slump; keep berm-into-trench fill, wind and drying. The GPU rate is `0.2 * uFrameScale`, clamped. The CPU field runs one step at each existing 0.1 s decay tick and is skipped when no cell is raised.

- [ ] **Step 4: Keep both stores together.** Call `deformationField.clear()` when `SnowTerrain` mounts, which covers context restoration. Implement the hook by reading the half-float target into a `Uint16Array` and converting with `THREE.DataUtils.fromHalfFloat`.
- [ ] **Step 5: Extend the browser test.** On a `?dev=1` page, cast Vortex Mountain for 1 s, wait 2 s, and assert that both heights at the aim point exceed 0.5 m and differ by less than 0.25 m.
- [ ] **Step 6: Run** `npm run validate && npm run test:browser`. Expected: PASS.
- [ ] **Step 7: Commit** `feat(snow): slide loose snow to a natural angle`.

### Task 7: Powder

**Files:**
- Create: `src/environment/sprayPool.ts`, `src/environment/sprayPool.test.ts`, `src/environment/SnowSpray.tsx`
- Modify: `src/environment/FallingSnowParticles.tsx`, `src/xr/SnowSurferController.tsx`, `src/App.tsx`

**Interfaces:**
- Produces: `class SprayPool { constructor(capacity = 600); readonly positions: Float32Array; readonly life: Float32Array; emit(count: number, origin: THREE.Vector3, velocity: THREE.Vector3, spread: number): void; step(dt: number, groundHeight: (x: number, z: number) => number): void; clear(): void }`; `getSprayRate(speed: number, bank: number): number` in particles per second.

- [ ] **Step 1: Write failing tests.** `getSprayRate(0, 0)` is 0. Rate rises with speed and with `|bank|`, equally for left and right. Emitting past capacity reuses the oldest particles without throwing. Particles die at or below the ground. One 0.05 s step and five 0.01 s steps end within 0.05 m. `clear()` leaves no live particles.
- [ ] **Step 2: Run** `npx vitest run src/environment/sprayPool.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Throw spray from the board's downhill edge, away from the turn, with gravity and air drag. Render as one `Points` draw with soft round sprites that grow and fade, tinted by the sun when backlit. Call `clear()` when the run loops. Use the same round sprite for falling snow, which is square today.
- [ ] **Step 4: Tone down the aim ring** to 0.25 opacity. Stage 2 replaces it.
- [ ] **Step 5: Add a `turn` page** to the browser test: hold W for 2 s, then W and A for 0.5 s.
- [ ] **Step 6: Run** `npm run validate && npm run test:browser`. Expected: PASS. `turn.png` shows a plume, and no square flakes.
- [ ] **Step 7: Commit** `feat(snow): powder spray and round snowflakes`.

### Task 8: Headset check and notes

**Files:**
- Modify: `CHANGELOG.md`, `README.md`, `docs/ARCHITECTURE.md`, `docs/SHADERS.md`, `docs/DEVICE_TESTING.md`

- [ ] **Step 1: Update the docs** for the new light, shadow pass, sliding snow, spray and browser test. Remove the screen-centre LOD description and the README's claim that the deformation buffer is toroidal, which it is not until stage 3.
- [ ] **Step 2: Run** `npm run validate && npm run test:browser` with and without `SNOWVR_GPU=1`. Expected: PASS.
- [ ] **Step 3: Commit** `docs: describe the stage 1 snow pipeline`.
- [ ] **Step 4: Owner checks on Quest 3** using `docs/DEVICE_TESTING.md`: snow and trails are visible in both eyes, sparkle does not swim, and `?dev=1` shows p95 below 13.5 ms while riding and casting. Record the numbers. If it misses, reduce in this order: spray count, shadow resolution, sparkle detail.
- [ ] **Step 5: Stop.** Stage 2 gets its own plan after this check. Merging to `main` deploys the site, so ask first.

## Deliberately left for later

Tumbling chunks and landing bursts arrive in stage 2 with the powers and jumps that
cause them. The slalom gates stay until stage 3 replaces the course.
