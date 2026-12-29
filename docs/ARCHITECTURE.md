# SnowVR Architecture

`SnowVR` is a WebXR downhill snowboard experience built with React Three Fiber, Three.js, `@react-three/xr`, and Vite.

## Core design principles

1. **Standalone-first:** Target Meta Quest 3 at 72 Hz without desktop tethering or cloud rendering.
2. **Snow you can move:** The player's powers change the snow, and the change is what they ride.
3. **Every power is needed:** Walls and chasms stop a rider who has no answer to them. `obstacles.test.ts` and `courses.test.ts` prove this with a simulated player, for every character.
4. **Third-person VR:** Ride with one hand and cast with the other, behind a horizon-stable chase camera.

## Entry points and state flow

- `src/main.tsx` mounts the React tree.
- `src/App.tsx` owns power selection, dev controls, and WebXR canvas setup.
- `src/game/useGameFlow.ts` owns which level is ridden, which menu is open, and what has been earned.
- `src/game/gameWorld.ts` creates the one object that holds the snow, growing shapes, ice bridges, rider, caster, boulders and penguins. Components move and draw it.
- `src/xr/store.ts` configures the `@react-three/xr` session store, enabling 72 Hz mode and fixed foveation when supported.

## Scene structure and WebXR integration

- `src/xr/store.ts` defines a deliberately small immersive-VR feature set. It disables unsolicited session offers and unused AR features, requests layers, sets fixed foveation to `0.5`, and selects 72 Hz when the runtime exposes it.
- Native WebXR always takes priority. The IWER Quest emulator is opt-in during development with `?emulate=1`; it is never force-installed over a connected headset.
- `SnowSurferController.tsx` reads input, steps the rider, and moves the chase camera. `terrainAim.ts` finds where the controller points on the snow.
- `comfort.ts` decides how the view in a headset comes round after a turn: Smooth, Blink or Steady. The choice is saved apart from progress.
- Reaching the finish fades to white, goes back to the start (`runCycle.ts`), and opens the results.

## The course

- `courses.ts` lists each course as data: where the powder, walls, gullies, chasms, jumps, penguins and tape are. All are the same length, so changing course only refills the same arrays and textures, without leaving VR.
- `courseProfile.ts` turns a course into functions of x and z. `courseMap.ts` bakes them into a texture with a 0.47 m cell: ground height, drift, height of trees and rocks, and powder depth, which is below zero on glacier ice. The shaders and the rider read the same numbers. `bakeGently.ts` does it in short slices, so the headset keeps drawing.
- `snowWindow.ts` moves the detailed 120 m window along with the rider. Moved snow scrolls with it, on the GPU and the CPU alike.
- `riderMotion.ts` is the rider's physics, with no rendering in it. It steps at 120 Hz whatever the frame rate. Faces steeper than 46 degrees are walls, but at walking pace a rider can always climb out of snow they moved themselves.
- A course's `ice` stretches are rivers of glacier ice. `RideSurface` tells the rider how `slick` the ground is and how much of a carved `groove` it holds: slick ice grips and pushes weakly, a groove grips hard and speeds the board along it. `Caster.ts` cuts Carve shallow there, so grooves are never ramps.
- `boardPose.ts` lays the drawn board across the snow under its nose and tail.
- `characters.ts` lists the riders as data: name, stars, model and perk. Perks change speed, jump, ice or Push a little, never enough to pass an obstacle without a power: `FASTEST` in `riderMotion.ts` caps everyone just below the speed at which a jump would carry over the big chasm.
- `rig.ts` says where each model bends, and `RiderCharacter.tsx` gives it joints when it loads. `pose.ts` works out each frame what the body should do, including grabs and signature tricks, and `poseBody.ts` bends the model to match. None of it affects the ride.
- `RideSurface.ts` joins the snow, the solid scenery, and `IceRibbon.ts`, the ice pieces that hang over gaps.

## Levels, stars and menus

- `levels.ts` says which course each level uses, the power it teaches, and its trick. `progress.ts` holds the rules for unlocking, and saves to `localStorage`.
- `quests.ts` watches a run for its three stars. `QuestKeeper.tsx` draws the tape and passes each star on as it is earned. `tapePointer.ts` works out which way the tape is for a character who can tell, and `TapeArrow.tsx` floats an arrow over them, in the world and not on the view.
- `menu.ts` holds what the menus say. `MenuScreen.tsx` shows it as a page; `MenuPanel.tsx` draws it on a floating panel in a headset, laid out by `panelLayout.ts`.

## Playtest mode and the snow lab

- `?test` opens everything and saves no progress. `spots.ts` lists the places each level offers.
- `src/lab/snowLab.ts` holds which snow effects are in the mix and which side is in view. The effects read shared 0 or 1 uniforms, `LAB_UNIFORMS`, so a flip rebuilds nothing. `SnowLabBench.tsx` listens for the flip and times each side; `gpuTimer.ts` asks the graphics chip, where the browser allows it.
- Blowing snow off crests (`Spindrift.tsx`), the bench and its badge exist only in playtest mode.

## Powers

- `castGesture.ts` answers a trigger pull at once and lets a sweep make the cast stronger. `desktopHand.ts` makes the mouse and keyboard act as that hand.
- `Caster.ts` decides where a cast lands, and reaches for a wall or chasm in the way.
- `snowShape.ts` describes each power as a target shape, once in TypeScript and once in GLSL. `ShapeQueue.ts` grows up to eight at a time.

## Scenery, animals and penguins

- `sceneryLayout.ts` places everything from a fixed seed. Solid things are baked into the course map, so they cast shadows and can be bumped into.
- `zoneAir.ts` gives each place its sky, haze and shade colours. `Atmosphere.tsx` writes them into uniforms that every material shares.
- `boulders.ts` holds the rocks stuck in snow walls, which are for show. `rollers.ts` holds the great ones that roll down a canyon: a Push throws them, and they slow a rider who hits one. `WallBoulders.tsx` draws both in one call.
- `src/monster/chase.ts` holds the rules of the snow monster, with no rendering in it: a course with a `monster` has one. `danger`, from 0 to 1, drives all that is seen, heard and felt. `wave.ts` places the lumps of the avalanche, always leaving a clear lane for the rider and camera, `rumble.ts` times the controller pulses, and `SnowMonster.tsx` draws it all in six calls. Its shadow is part of the snow shader, which skips it elsewhere.
- `herd.ts` never affects the game.
- `flock.ts` moves the penguins. Rescued ones repeat the rider's path from `FollowTrail`, jumps included.

## Terrain and deformation

- The detailed terrain is a 120 m square of 256 x 256 segments that follows the rider. Its CPU copy uses the same triangle split as Three.js `PlaneGeometry`.
- `SnowDeformationBuffer.ts` maintains two 1024 x 1024 `RGBA16F` render targets. Channels store depression, raised snow, ice (negative for packed snow), and wetness.
- Offscreen passes run through `withPreservedRenderTarget`. The helper temporarily disables Three.js WebXR camera substitution so those passes retain their orthographic simulation camera, then restores both the headset render target and the previous XR state.
- `RideableDeformationField.ts` applies the same stamps and shapes to a 257 x 257 CPU field, which avoids reading back from the GPU. The browser test compares the two after 30 simulated seconds.
- Board stamps are normalized to a 72 Hz reference rate. Sliding, wind refill, and drying use elapsed time.
- Loose raised snow slides until no face is steeper than 38 degrees. `slide.ts` holds the rule and the CPU step; the GPU simulation applies the same one. Ice, wet snow, and snow packed by a power hold their shape.
- Board carving is capped by `brushCaps.ts`, so a trail stays shallow however long a line is held.
- Board carving remains visual-only so the rider does not sink continuously into the track being created directly beneath it.

## Effects, audio, and UI

- `tricks.ts` turns the drawn rider and board in the air; the ride itself is unaffected. `PraiseBurst` draws the rainbow and stickers.
- `CastAura` draws a power's flames or sparkles on the rider: 150 points moved entirely by the vertex shader.
- Falling snow uses 1,200 CPU-updated points. The board and the powers throw powder from `SprayPool`, a fixed set of 900 particles, and big casts throw solid chunks.
- The snow terrain material is a non-raw `ShaderMaterial` that includes `tonemapping_fragment`, `colorspace_fragment`, and `fog_fragment` in the same order as Three.js built-in materials. Without those includes the terrain bypasses ACESFilmic tone mapping and sRGB encoding while every other object receives both.
- Sky, fog, sun, and peak values come from `src/environment/atmosphereConfig.ts`. The sun sits 18 degrees up, ahead and to one side of downhill. `snowLightingChunk.ts` holds the lighting shared by the patch, the far ground, the peaks, and the spray.
- Beyond the 120 m patch, `farTerrainGeometry.ts` draws the whole run at low detail, widening to 480 m either side, with the patch cut out of it. Two sunlit peak rings at 520 m and 760 m carry their own haze, because scene fog would flatten both to one colour.
- `SnowShadowPass.ts` marches the combined heightfield toward the sun into a 512 x 512 texture, at half rate while the snow moves and once more when it settles. The rider's long shadow is analytic, in the snow shader.
- Falling snow wraps toroidally around the camera on all three axes, so the particle budget follows the rider instead of staying at the world origin.
- A multiply-blended contact shadow quad under the board adds to the long sun shadow. Three.js shadow maps remain outside budget.
- Snow detail fades with distance from the viewer and depends only on world position, so it stays fixed to the ground and agrees between the two eyes. Native fixed foveated rendering is configured separately in `src/xr/store.ts`.
- Base terrain slopes are precomputed into a texture. Deformation slope is sampled per pixel, so trails are sharper than the 0.47 m mesh.
- The deformation simulation pass suspends when no brush is active and residual decay is below a visible threshold. It resumes on the first brush stamp or cast.
- The render loop keeps per-frame allocations to a few small objects. Scratch vectors, quaternions, and planes live in refs or module scope.
- WebGL context loss is recovered rather than fatal: the canvas listens for `webglcontextlost` / `webglcontextrestored`, which the Quest browser raises on headset sleep and resume. The visible and rideable snow are cleared together.
- `AudioDirector.ts` plays every sound, at most twelve effects at once, and fades between two music tracks past the chasm. `listen.ts` turns what happened in a frame into sounds. If a file fails to load the game is just quieter.
- The always-available XR status panel shows the active power, rider speed, and CAST/READY state near the rider.
- `?dev=1` adds a head-following XR diagnostics panel. It and the DOM panel share render-loop measurements: FPS, average and p95 frame time, fixed foveation, XR refresh rate, and projection-layer dimensions.

## Performance budgets

| Resource | Current budget |
| --- | ---: |
| Terrain mesh | 256 x 256 segments (257 x 257 vertices) |
| Course map | 257 x 1,281 RGBA float texture |
| Deformation state | 1024 x 1024 RGBA16F, ping-pong |
| Rideable deformation mirror | 257 x 257, four CPU float channels |
| Whole scene | 60 draw calls, 450,000 triangles |
| Audio files | 3 MB in total |
| Falling snow points | 1,200 |
| Quest target | 72 Hz, foveation 0.5 |
| Fog range | 60 m to 700 m, shared by every fogged material |
| Sun shadow map | 512 x 512, up to 40 steps per texel |
| Far ground | 32,457 vertices, 1 draw call |
| Peaks | 2 rings, 2 draw calls, own haze |
| Board spray | 900 points |
| Release gate | p95 frame time < 13.5 ms in all three benchmark scenes |

Run `npm run validate` before deployment. It performs the TypeScript check, unit tests, and the production Vite build. Then run `npm run test:browser`, which plays the built game in a real browser and fails on any shader or console error. Deployment runs both.
