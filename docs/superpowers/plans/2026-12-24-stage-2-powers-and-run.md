# Stage 2: Powers and the Run Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One 460 m run whose obstacles need four snow powers, through varied scenery, with rescued penguins following the rider.

**Architecture:** A pure course function is baked into one static texture. The 120 m snow window scrolls down it with the rider. Powers emit `SnowShape` records that the GPU and CPU stores both evaluate with the same formula. Rider physics, casting, ribbon, scenery and penguins are separate modules.

**Tech Stack:** React 19, Three.js 0.165, React Three Fiber 9, `@react-three/xr` 6.6, Vite 6, Vitest 3, Playwright. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-24-snow-powers-design.md`

## Global Constraints

- 72 fps on Quest 3, p95 frame time below 13.5 ms.
- Camera keeps a level horizon and never rolls or shakes.
- No per-frame allocations. No GPU readback outside `src/ui/testHook.ts`.
- Do not reduce the 1024² deformation texture or the 256² terrain mesh.
- GPU and CPU snow change by the same rule, on the same frames.
- Texture steps stay larger than half-float spacing (0.002 for values from 2 to 4).
- No text or menus are needed to understand an obstacle.
- Imports are extensionless; no two modules may differ only by case.
- Stage files by explicit path. Never `git add -A`. Do not push: pushing `main` deploys.
- Never report a visual step as passed unless the image was opened and looked at.

**Full check**, run at the end of every task: `tsc --noEmit`, `vitest run` and `vite build` in parallel; then `npm run test:browser` with and without `SNOWVR_GPU=1` in parallel. Expected: every test and scenario passes.

## Review Focus

1. Rider falls in the chasm with penguins in tow: they wait at the edge and never follow the fall. (Task 9)
2. The snow has gone idle and the window scrolls: rows must still shift in both stores. (Task 2)
3. Tracking drops or focus is lost mid-gesture: the cast is cancelled, not fired at a wild size. (Task 5)
4. A ramp is raised under the rider or against the canyon wall: no launch into the sky, no getting stuck. (Task 3)
5. The frame rate is 20 fps: the rider must not pass through the wall or ribbon. (Tasks 3 and 6)

## File Structure

| File | Responsibility |
|---|---|
| `src/course/courseProfile.ts` | Pure height, drift, powder and zone functions |
| `src/course/courseMap.ts` | Bakes the profile to arrays; replaces lookups in `terrainMath.ts` |
| `src/snow/snowWindow.ts` | Where the detailed window is and when it steps |
| `src/snow/snowShape.ts` | Shape record, CPU formula and matching GLSL |
| `src/snow/ShapeQueue.ts` | Growing shapes, fixed pool of 8 |
| `src/ride/riderMotion.ts` | Pure rider physics |
| `src/ride/RideSurface.ts` | Snow and ribbon as one ground |
| `src/ride/IceRibbon.ts`, `IceRibbonMesh.tsx` | Ice over gaps |
| `src/powers/powers.ts`, `castGesture.ts`, `placement.ts`, `PowerCaster.tsx` | Choosing, measuring, placing and drawing casts |
| `src/scenery/sceneryLayout.ts`, `Scenery.tsx`, `zoneAir.ts` | Props, their instances and air colour |
| `src/animals/animals.ts`, `Animals.tsx` | Wildlife that ignores the game |
| `src/audio/soundBank.ts`, `AudioDirector.tsx`, `public/audio/` | Loading, mixing and triggering sound |
| `src/penguins/followTrail.ts`, `flock.ts`, `Penguins.tsx` | Path memory, behaviour and drawing |

Deleted once replaced: `SlalomPoles`, `poleLayout`, `loopTransition`, `SpellManager`, `GPGPUSpellParticles`, `GPGPUParticleSystem`, and their tests.

---

### Task 1: The course

**Files:** Create `src/course/courseProfile.ts`, `courseMap.ts`, and tests for both.

**Interfaces — Produces:**
- `COURSE = { startZ: -60, endZ: 540, finishZ: 460, powder: [70, 125], wall: [150, 158], gully: [180, 290], chasm: [320, 342] }`
- `courseHeight(x, z): number`, including drift; `courseDrift(x, z): number`, metres of removable snow
- `coursePowder(x, z): number` 0..1; `gullyCentre(z): number`, the riding line's x, 0 outside the gully
- `COURSE_ROWS = 1281`, `COURSE_COLUMNS = 257`; row 0 is `endZ` and z falls as rows rise, as in `terrainMath`
- `COURSE_MAP: Float32Array` RGBA = height, drift, caster height (zero until Task 8), powder; `COURSE_GRADIENT: Float32Array` RG, same meaning as today
- `getCourseHeight(x, z)`, split along the same triangle diagonal as `getTerrainHeight`

- [ ] **Step 1: Write failing tests**

```ts
it('falls overall from start to finish', () =>
  expect(courseHeight(0, 0) - courseHeight(0, 460)).toBeGreaterThan(45))
it('blocks the canyon mouth with 5 m of removable snow', () => {
  for (let x = -14; x <= 14; x += 2) expect(courseDrift(x, 154)).toBeCloseTo(5, 0)
  expect(courseDrift(0, 140)).toBe(0)
})
it('makes the wall face steeper than 50 degrees', () =>
  expect(steepestRise(0, 148, 154)).toBeGreaterThan(Math.tan(50 * Math.PI / 180)))
it('keeps the far lip level with the near lip', () => {
  expect(Math.abs(courseHeight(0, 343) - courseHeight(0, 319))).toBeLessThan(0.3)
  expect(courseHeight(0, 331)).toBeLessThan(courseHeight(0, 319) - 12)
})
it('bends the gully three times by at least 9 m', () => expect(countTurns(gullyCentre, 180, 290, 9)).toBe(3))
it('has no accidental blockers on the riding line', () =>
  expect(steepestRiseOutside(['wall', 'chasm'])).toBeLessThan(Math.tan(25 * Math.PI / 180)))
it('matches the baked map at every grid point sampled', () => { /* 200 seeded points, 1e-4 */ })
```

`steepestRise`, `steepestRiseOutside` and `countTurns` are local test helpers stepping 0.47 m along `gullyCentre`.

- [ ] **Step 2:** Run `npx vitest run src/course`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement.** Reuse `gradientNoise3D` and the 0.12 base slope. Rolling ridges fade to zero within 12 m of the riding line. Canyon walls rise 12 m at over 55 degrees, 9 m either side of `gullyCentre`. Gradients are differenced from the baked heights, not recomputed. Baking must take under 500 ms on this desktop; log it once in the test.
- [ ] **Step 4:** Run the tests. Expected: PASS. Commit `feat(course): author the 460 m run`.

### Task 2: Snow that travels with you

**Files:** Create `src/snow/snowWindow.ts` and test. Modify `SnowDeformationBuffer.ts`, `RideableDeformationField.ts`, `SnowTerrain.tsx`, `SnowMaterial.ts`, `SnowShadowPass.ts`, `FarTerrain.tsx`, `farTerrainGeometry.ts`, `DistantMountains.tsx`, `SkyDome.tsx`, `SnowSurferController.tsx`, `SnowSpray.tsx`, `FallingSnowParticles.tsx`, `testHook.ts`, `smoke.mjs`. Delete slalom and loop modules.

**Interfaces — Produces:**
- `WINDOW_STEP = 1.875` (4 mesh cells, 16 texels); `WINDOW_LEAD = 25`
- `windowCentreFor(riderZ): number`, a multiple of the step, clamped to keep the window on the course
- `RideableDeformationField.scrollTo(centreZ)` and `SnowDeformationBuffer.scrollTo(renderer, centreZ)`; both expose `centreZ`

- [ ] **Step 1: Write failing tests**

```ts
it('keeps a shape at the same world place after scrolling', () => {
  raiseAt(field, 0, 30); const before = field.getHeightOffset(0, 30)
  field.scrollTo(field.centreZ + 10 * WINDOW_STEP)
  expect(field.getHeightOffset(0, 30)).toBeCloseTo(before, 5)
})
it('enters clean snow and forgets what leaves', () => { /* scroll 120 m on and back: offset is 0 */ })
it('steps rarely while the rider jitters on a boundary', () => { /* +-0.1 m for 100 calls: at most 1 step */ })
```

Browser scenario `scroll`: cast, `settle(5)` so the simulation idles, move the window 30 m through the test hook, then compare `sampleSnow` along the shape. Expected gap under 0.35 m.

- [ ] **Step 2:** Run. Expected: FAIL, `scrollTo` is not a function.
- [ ] **Step 3: Implement.** The GPU scroll is one extra pass that reads the old state at a whole-texel offset and writes zero to entering rows. The CPU uses `copyWithin` and `fill`. A scroll always runs, idle or not, and marks shadows stale. The snow mesh moves to `centreZ` and reads the course texture through a `uWindowRow` uniform.
- [ ] **Step 4: Ground outside the window.** One coarse course mesh, vertices every 1.875 m within 60 m of the line and widening to 480 m. Its fragments are discarded inside the window, and the window mesh gets a 2 m skirt to hide cracks. Peaks and sky move with the rider's z and down the 0.12 slope.
- [ ] **Step 5: End of the run.** Past `finishZ` the rider slows to a stop. Boost, or 6 s, fades out and restarts at z = 0 with both stores cleared.
- [ ] **Step 6:** Run the full check. Open `scroll.png` and new shots at z = 0, 140, 250 and 400. Expected: no seam, no crack, no pop at the window edge. Commit `feat(snow): scroll the detailed window down the run`.

### Task 3: Riding with weight

**Files:** Create `src/ride/riderMotion.ts` and test, `src/ride/RideSurface.ts`. Modify `SnowSurferController.tsx`, `surfacePhysics.ts`, `SkiPenguinCharacter.tsx`, `SnowSpray.tsx`.

**Interfaces — Produces:**

```ts
interface Ground { getHeight(x: number, z: number, y: number): number
  getNormal(x: number, z: number, target: THREE.Vector3): THREE.Vector3
  getIce(x: number, z: number): number; getWetness(x: number, z: number): number; getPowder(x: number, z: number): number }
interface RiderInput { turn: number; forward: number; boost: boolean }
interface RiderState { position: THREE.Vector3; velocity: THREE.Vector3; heading: number; bank: number
  grounded: boolean; airTime: number; checkpoint: THREE.Vector3
  event: 'none' | 'launch' | 'land' | 'fall' | 'respawn'; landingQuality: number }
stepRider(state: RiderState, input: RiderInput, ground: Ground, dt: number): void  // mutates state
```

- [ ] **Step 1: Write failing tests** on small analytic grounds:
  - leaves a 30 degree lip at 16 m/s, and lands within 5% of the ballistic distance (gravity 14)
  - stays grounded over 0.3 m ripples at 11 m/s
  - landing along the slope keeps at least 95% of speed; landing flat from 5 m keeps 50–75%
  - is stopped by a rise steeper than 45 degrees, but slides along a wall met at a shallow angle
  - powder 1 limits speed to 2.5 m/s within 1 s; ice above 0.5 cancels it
  - 6 m below the chasm lip gives `fall`, then `respawn` at the checkpoint within 1.1 s
  - ground rising 6 m under the rider in 0.5 s lifts them, with upward speed never above 9 m/s
  - at `dt = 0.05` and 28 m/s, never ends a step on the far side of a 1 m thick wall
- [ ] **Step 2:** Run `npx vitest run src/ride`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement,** moving the existing steering, ice, friction and slope rules unchanged. Substep at 1/120 s. Grounded speed follows the surface; launch when the ground drops more than 0.03 m below the ballistic path. Air steering is 35% of ground steering. The checkpoint is the last grounded point at least 6 m before the chasm.
- [ ] **Step 4: Camera and feedback.** In the air the camera eases back 1.5 m and follows height at a third of its ground rate, horizon level. Landings throw spray scaled by `1 - landingQuality`; powder sinks the board 0.35 m. The rider crouches before landing.
- [ ] **Step 5:** Full check, open the images, commit `feat(ride): airtime, landings, walls and deep powder`.

### Task 4: Power-sized snow

**Files:** Create `src/snow/snowShape.ts`, `ShapeQueue.ts` and tests. Modify both snow stores, `slide.ts`, `decaySchedule.ts`, `SnowMaterial.ts`, `SnowTerrain.tsx`, `testHook.ts`, `smoke.mjs`.

**Interfaces — Produces:**

```ts
type PowerId = 'raise' | 'push' | 'carve' | 'freeze'
interface SnowShape { kind: PowerId; x: number; z: number; heading: number
  length: number; width: number; height: number; age: number }  // (x, z) is the near end
evaluateShape(shape: SnowShape, x: number, z: number, drift: number, out: ShapeSample): void
// ShapeSample: { raise, dig, clear, ice, packed }, metres except the last three, 0..1
snowShapeChunk: string                       // the same formula in GLSL
class ShapeQueue { add(shape: SnowShape): void; step(dt: number): void; readonly active: readonly SnowShape[] }
```

| Shape | Form at full size |
|---|---|
| Raise | Ramp 10 m long, 6 m wide, rising to 6 m as `(u/L)^1.2`, then a 1.2 m drop |
| Push | Corridor 16 m by 5 m: raised snow removed, drift dug to the floor, soft edges |
| Carve | Segment 4 m long: 1.8 m deep, banks 1.6 m high, 7 m bank to bank |
| Freeze | Segment 4 m long, 3.5 m wide, ice 1 |

- [ ] **Step 1: Write failing tests:** full height at the lip; launch face below 45 degrees everywhere; Push leaves the floor within 0.15 m of `courseHeight - courseDrift`; growth finishes in 0.5 s and gives the same result at 20 and 72 fps; a Raise keeps 90% of its height after 20 s; a ninth shape finishes the oldest at once rather than dropping it.
- [ ] **Step 2:** Run. Expected: FAIL, module not found.
- [ ] **Step 3: Implement.** Shapes set the snow toward a target with `max`, so repeats never pile up. Three store rules change, in both stores: raised snow may reach 3.4 units and depression 5; negative ice means packed snow, which does not slide and is not drawn as ice; the 15% per second refill applies only below 0.25 units, so trails fill in but channels stay. `MIN_SLIDE_FLOW` becomes 0.004 and raised decay ticks every 2 s, for half-float spacing at these heights.
- [ ] **Step 4:** Replace the browser scenarios `mountain`, `mountainLater`, `channelLater`, `ice` and `recover` with one per power, each cast through a hook `cast(shape)` and checked with `assertShapesAgree`. Expected: worst gap under 0.35 m and mean under 0.1 m, on both renderers.
- [ ] **Step 5:** Full check, open all four images, commit `feat(snow): ramps, corridors, channels and ice as shared shapes`.

### Task 5: Casting

**Files:** Create `src/powers/powers.ts`, `castGesture.ts`, `placement.ts`, `PowerCaster.tsx` and tests. Modify `SnowSurferController.tsx`, `App.tsx`, `SpellBar.tsx`, `XRStatusPanel.tsx`, `inputState.ts`, `SnowSpray.tsx`. Delete the old spell and GPGPU particle modules.

**Interfaces — Produces:**
- `POWERS: readonly { id: PowerId; name: string; key: string; mode: 'gesture' | 'paint'; color: string }[]`, keys 1–4 in the order Raise, Push, Carve, Freeze
- `stepGesture(state, sample, dt): { fired: boolean; strength: number }`, strength 0.35..1
- `placeShape(power, strength, rider, aim, out: SnowShape): void`

- [ ] **Step 1: Write failing tests:**
  - an upward sweep of 0.5 m in 0.3 s fires Raise above 0.9; 0.15 m fires below 0.5; a hold without movement fires at 0.6 on release
  - a tracking gap or a jump over 0.4 m in one frame cancels, as does lost focus
  - Raise and Push follow the direction of travel and start at least `4 + 0.5 * speed` metres ahead
  - painting while riding at 16 m/s leaves no gap between segments
- [ ] **Step 2:** Run. Expected: FAIL, module not found.
- [ ] **Step 3: Implement.** Desktop drag maps 180 px to full strength; E fires at 0.6 or paints. The big ring becomes a faint ground outline of the shape to come. Haptics rise with the gesture, then one pulse as the snow lands.
- [ ] **Step 4: Impact.** Casts throw snow from the shape's edges through the spray pool, plus 48 pooled tumbling chunks that sink on landing. Nothing may draw over 5% of the frame as pure white; add that check to the four power scenarios.
- [ ] **Step 5:** Full check, open the images, commit `feat(powers): gesture casting for four powers`.

### Task 6: Ice over nothing

**Files:** Create `src/ride/IceRibbon.ts`, `IceRibbonMesh.tsx` and test. Modify `RideSurface.ts`, `placement.ts`.

**Interfaces — Produces:** `class IceRibbon { extend(x, y, z, heading): void; heightAt(x, z, y): number | null; step(dt): void; clear(): void }`, a pool of 64 pieces, each 2 m long and 3.5 m wide, lasting 12 s.

- [ ] **Step 1: Write failing tests:** a ribbon from the near lip carries a rider across all 22 m; `heightAt` ignores a ribbon more than 1 m above the rider; at `dt = 0.05` a rider falling at 15 m/s still lands on it; pieces vanish oldest first; `clear` on restart.
- [ ] **Step 2:** Run. Expected: FAIL, module not found.
- [ ] **Step 3: Implement.** Freeze makes ribbon where the ground is over 2 m below the line between lips, or when the rider is airborne, where it starts under their predicted path. Its look matches ground ice: turquoise, white cracks, lit edges. It cracks for its last 2 s.
- [ ] **Step 4:** Browser scenario `bridge`. Full check, open the image, commit `feat(powers): freeze bridges across gaps`.

### Task 7: Prove every obstacle needs a power

**Files:** Create `src/course/obstacles.test.ts`. Tune `courseProfile.ts`, `snowShape.ts`, `placement.ts`.

- [ ] **Step 1: Write a simulated rider** that steers for `gullyCentre`, holds forward, optionally boosts, and casts at given z values, using the real course, stores and `stepRider`.
- [ ] **Step 2: Write the table as tests:**

| Obstacle | No power | With power |
|---|---|---|
| Powder | takes over 18 s | Freeze: under 6 s |
| Wall | never passes z = 158 in 20 s, boosting or not, at any x | Push passes; Raise passes |
| Gully | exits below 60% of entry speed | Carve: above 85% |
| Chasm | falls at every speed up to 34 m/s | Raise with boost; Freeze alone; Raise without boost then Freeze |

- [ ] **Step 3:** Run. Expected: the wall and chasm rows without powers pass; some others fail. Tune terrain and shape sizes, not the thresholds, until all pass. Each run must finish within 10 s.
- [ ] **Step 4:** Browser scenario `fullRun` plays start to village with scripted casts. Full check, open images at each obstacle, commit `test(course): prove each obstacle needs its power`.

### Task 8: A mountain worth looking at

**Files:** Create `src/scenery/sceneryLayout.ts`, `Scenery.tsx`, `zoneAir.ts` and tests. Modify `courseMap.ts`, `SnowMaterial.ts`, `SnowShadowPass.ts`, `Atmosphere.tsx`, `SkyDome.tsx`, `atmosphereConfig.ts`.

**Interfaces — Produces:** `SCENERY: readonly { kind: 'pine' | 'rock' | 'arch' | 'igloo' | 'flag'; x: number; z: number; scale: number; turn: number }[]`; `airAt(z, out): void`, writing horizon, zenith and shade colours.

- [ ] **Step 1: Write failing tests:** nothing solid within 7 m of the riding line, or 3 m of the canyon floor; layout is identical every load; at least 150 pines and 5 arches; colours change by no more than 2% per metre; total scenery at most 120,000 triangles in at most 8 draw calls.
- [ ] **Step 2:** Run. Expected: FAIL, module not found.
- [ ] **Step 3: Implement.** Pines are three snow-loaded tiers over dark green. Canyon faces steeper than 45 degrees show layered rock with snow on the ledges. The village has 7 igloos with warm doorways and strings of flags. Bake prop heights into the course map's third channel; the shadow pass counts them as casters but not as ground. Fog and sky use the same tone-mapped colour at every z.
- [ ] **Step 4: Animals.** `stepAnimals(animals, riderPosition, dt)`, moods `'idle' | 'graze' | 'flee' | 'fly'`. Failing tests first: 5 reindeer, 6 hares, 4 goats, 5 seals and 1 eagle; none ever within 6 m of the riding line, even when fleeing; hares flee when the rider is within 14 m; positions repeat on restart. Together under 25,000 triangles and 8 draw calls.
- [ ] **Step 5:** Take shots at z = 20, 100, 145, 235, 310 and 420. Expected on opening them: six clearly different places, the next obstacle visible in each, no hard horizon line, and `ride` still passes its whiteness check. Commit `feat(scenery): pines, canyon, glacier and village`.

### Task 9: Penguins

**Files:** Create `src/penguins/followTrail.ts`, `flock.ts`, `Penguins.tsx` and tests. Modify `App.tsx`, `SnowSurferController.tsx`.

**Interfaces — Produces:**
- `class FollowTrail { record(state: RiderState): void; sample(metresBehind: number, out: TrailPoint): void; rewindTo(checkpoint: THREE.Vector3): void }`, one point per 0.25 m, 160 points
- `stepFlock(flock, riderState, trail, dt): void`; moods `'waiting' | 'joining' | 'sliding' | 'cheering'`

- [ ] **Step 1: Write failing tests:** 3 penguins wait at each of 4 obstacles; they join once the rider is past it, not before; 12 follow by the village, 1.6 m apart, none overlapping; they repeat a jump at the same height; after a fall all are behind the checkpoint and none is below the lip; restart returns them to their places; a landing with quality above 0.8 after 0.8 s of air makes them cheer.
- [ ] **Step 2:** Run. Expected: FAIL, module not found.
- [ ] **Step 3: Implement.** Model in code, at most 700 triangles: round body, white belly, orange beak and feet, coloured scarf. Bodies and wings are two instanced meshes for all 32 birds, including 20 villagers. Motion is squash, hop, wave, look-at-rider and belly-slide. At the powder one is stuck to the waist; at the wall they look up; at the chasm they peer over.
- [ ] **Step 4:** Browser scenarios `rescue` (followers behind the rider) and `village`. Full check, open the images, commit `feat(penguins): stranded penguins join the ride`.

### Task 10: Sound, speed and handover

**Files:** Modify `SnowAudioController.tsx`, `DevOverlay.tsx`, `README.md`, `CHANGELOG.md`, `docs/ARCHITECTURE.md`, `SHADERS.md`, `DEVICE_TESTING.md`.

- [ ] **Step 1: Sound.** `AudioDirector` takes game events (`cast`, `launch`, `land`, `fall`, `join`, `cheer`) and plays the matching file from `public/audio/`, at most 12 voices, with slight pitch variation. Two music tracks cross-fade over 3 s at z = 342. M toggles music and remembers it. Failing tests first: events map to files that exist; a missing file is silent and logs no error; voices are capped; everything stops on unmount; total size under 3 MB. Add the machine-generated credit to the start panel and README.
- [ ] **Step 2: Measure** on desktop: CPU time per frame during `fullRun`, draw calls and triangles. Expected: p95 script time under 4 ms, at most 60 draw calls and 450,000 triangles. Record the numbers in `DEVICE_TESTING.md`; they do not replace a Quest check.
- [ ] **Step 3:** Update the docs, run the full check, commit `docs: describe powers, the run and penguins`.
- [ ] **Step 4: Owner plays** in the browser, then on a Quest 3: comfort in jumps, frame rate by zone, gesture feel, and whether each obstacle is understood without help.
