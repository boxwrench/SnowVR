# Changelog

## Unreleased

### Added

- A snow lab in playtest mode: billowing powder, rainbow glints, blowing snow and glowing walls,
  one at a time or together, with a flip back to today's snow while riding. Nothing changes in the
  ordinary game. The ideas come from the snow in [wobble-fx](https://github.com/dxu/wobble-fx) by dxu.
- The title page links to the project on GitHub.
- A Comfort page, for anyone turning makes queasy in VR. Smooth is the view as it was. Blink holds
  the view still and puts it behind the rider in a soft white blink after a big turn. Steady always
  faces down the mountain. The choice is remembered on the device.
- Playtest mode: open the game with `?test` on the end of its address. Every level, character
  and power is open, each level lists places to go straight to, and nothing is saved.
- Riders move: knees soak up the snow, arms balance, heads look into the turn and tails swing.
- Riders grab the board in a flip or a spin. Two turns, or a flip and a spin together, take it
  off their feet for a trick of their own: Kelly's belly slide, Tiffany's baton twirl, Cody's
  kickflip, Travis's air guitar, Chad's handstand and Kevin's helicopter. Each has its own word.

### Changed

- A new trailer and stills on the project page, showing every level, rider and trick.

## [0.4.0] - 2026-12-25

SnowVR becomes an adventure: five levels that each ride differently, stars to earn, and
six characters to collect.

### Added

- A title screen, with levels, characters and controls. In a headset it floats in front of
  you: point and pull the trigger. X, Y or Escape opens it in the middle of a run.
- Two levels, Powder Bowl and Pillow Woods. Each teaches a power, and finishing one opens
  the next. The original run is now The Big Mountain: always open, with every power.
- A third level, Boulder Canyon, which teaches Push: a striped gorge closed by walls of snow
  and boulders, then one that winds, where great boulders drop off the rims and roll down the
  run. Push them away or steer round them; running into one only costs speed.
- A fourth level, Glacier Gulch, which teaches Carve: two winding rivers of glacier ice under
  the northern lights. A board barely bites on bare ice and slides wide in the bends; a carved
  groove holds it and is much faster. Sliding off only costs speed.
- The finale, The Snow Monster: a living avalanche wakes as you pass and chases you to the
  village. Its shadow and glowing eyes slide past you, snow curls in from both sides, and
  your hands feel its heartbeat. It trips over whatever your powers leave behind, bursts out
  behind walls for you to Push, and only rolls you into a snowball if it catches you.
- Three stars on every level: all the penguins, a named trick, and a hidden mixtape.
  Stars and levels are remembered on the device.
- Jump, with A on the right controller or J on a keyboard. B still steps through the powers.
  Thanks to Roberto Montalti (rhighs), whose rules keep it from replacing them.
- Six characters to collect, with stars. Kelly the penguin starts. Tiffany the Arctic Fox is
  the fastest, Cody the Snow Hare jumps highest, Travis the Polar Bear has the strongest
  Push, Chad the Seal flies on ice, and Kevin the Snowy Owl has an arrow, made from a
  cassette, that points to the hidden mixtape.
- Opening the menu brings the rider to a full stop; before, they kept creeping downhill.
- Rescued penguins give back: each one makes the board faster and jumps higher, and
  adds to a trail of light behind it.

### Security

- The development server answers only this computer, and Vite is updated past a flaw that
  let anyone on the same network run code through it. The published game was not affected.

## [0.3.0] - 2026-12-25

SnowVR becomes a game: a run from the summit to the village, with obstacles in
the way and four powers that reshape real-looking snow to get past them.

### Highlights

- A 460 m run through deep powder, a snow wall, a winding gully and a chasm.
- Raise, Push, Carve and Freeze answer the trigger at once, and show on the penguin.
- Flips and spins, praised in full nineties style.
- Twelve stranded penguins to bring home, and animals along the way.
- Low sun, long shadows, and snow that slides, sprays and sparkles.
- Music for the ride and for the village.

### Fixed

- The snow renders again. In 0.2.0 its shader never compiled, because the fog
  code read a variable that was never declared.
- E and Shift cast spells on desktop, and casting stops when the window loses focus.
- The stick sets the pace, and the board rolls out over a few seconds when it is let go.
- Deep powder and the gully slow the board without bogging it down.
- The board lies across the snow instead of digging its nose into every rise.
- The rider no longer pitches forward when riding across or up a slope.
- A jump that comes up just short of the chasm's far side no longer leaves the rider stuck on its wall.
- A sound that has changed is heard at once, not after the browser's saved copy expires.
- Board trails no longer grow into 1.8 m spikes.
- The snow you see and the snow you ride no longer drift apart over time, when
  idle, or after the headset sleeps.

### Added

- A 60-second demo video, linked from the README.
- Flips and spins in the air, with a rainbow behind the board and a burst of stars and hearts.
- Nineties callouts for big jumps, wipeouts, new friends and obstacles beaten.
- In a headset, the view follows the rider's turns smoothly, with a limit on how fast it swings.
- Flames, frost, sparks or a shockwave around the penguin while a power is used.
- Low sun, blue shade, new sky, distant ground, and sunlit peaks.
- Terrain shadows and a long rider shadow.
- Wind ripples, powder grain, and sparkle fixed to the ground.
- Loose snow that slides to a natural angle, and powder spray from the board.
- A 460 m run: deep powder, a snow wall, a winding gully, a chasm and a village.
- Four powers that reshape the snow, Raise, Push, Carve and Freeze, which answer the trigger at once.
- Jumping, landing and falling. Freeze builds ice bridges over gaps.
- Pines, canyon rock, ice arches and igloos, with different air in each place.
- Reindeer, hares, goats, seals and an eagle, and twelve stranded penguins to rescue.
- Music and recorded effects. M turns the music off.
- A browser test that plays the built game and blocks deployment on any shader error.

### Changed

- The rider is the optimized penguin model.

### Removed

- The four elemental spells, their particles, and the endless loop of slalom gates.

## 0.2.0

### Fixed

- Snow terrain now applies ACESFilmic tone mapping and sRGB output encoding.
  The custom `ShaderMaterial` previously wrote `gl_FragColor` directly, so the
  surface covering most of the screen was colour-mismatched against every other
  object in the scene.
- Slalom pole instance matrices are written in a layout effect instead of a
  memo. The memo ran before React attached the mesh ref, leaving all ten poles
  at `InstancedMesh`'s zero-initialised matrices and therefore invisible.
- Falling snow follows the camera instead of staying in a fixed box at the world
  origin, where it was absent for most of the run.
- The mountain backdrop is visible again. It sat beyond fog far and rendered as
  a flat band.
- The rider character no longer banks at double the intended angle. Bank roll was
  applied both by the parent group and by the character's own root.
- Character animation inputs are sampled in the render loop instead of read from
  refs during render, where they were stale between throttled re-renders.
- WebGL context loss is recovered instead of leaving a permanently black canvas.
  The Quest browser raises it on headset sleep and resume.

### Added

- Shared `src/environment/atmosphereConfig.ts` as the single source of sky, fog, sun,
  and backdrop values.
- Cavity occlusion in carved snow, so trenches and melt holes read as depth.
- Multiply-blended contact shadow grounding the rider.
- Three-layer parallax mountain backdrop replacing the single ring.
- Precomputed base-normal texture for the terrain vertex shader.
- Idle suspension for the deformation simulation pass.
- Three-scene device benchmark with a p95 target below 13.5 ms, recorded in
  `docs/superpowers/plans/2026-07-29-v0.2-baseline.md`.

### Changed

- The snow shader's quality tiers are renamed from "foveal" to screen-centre LOD,
  which is what they are. `uLodCenter` is static and unrelated to the native
  fixed foveated rendering configured in `src/xr/store.ts`. Behaviour and
  thresholds are unchanged.
- The render loop no longer allocates vectors, quaternions, or planes per frame.

### Removed

- Unreferenced `SpellParticleSystem.tsx` and the `CinematicPostProcessing.tsx`
  stub, and the unused `uResolution` uniform from the snow shader.

## [0.1.0] - 2026-07-29

SnowVR's first playable release establishes the project as a third-person
WebXR snowboarding and terrain-spell sandbox for Meta Quest 3 and desktop
browsers.

### Highlights

- Native immersive WebXR rendering with a horizon-stable third-person chase
  camera, Quest controller input, haptics, and fixed foveated rendering.
- GPU snow deformation with persistent board carving, trenches, wet slush,
  ice, berms, and mountains.
- Four controller-aimed spells:
  - Hydro Stream cuts a rideable wet halfpipe with raised sidewalls.
  - Glacier Trail paints a wide ice route that accelerates the board.
  - Thermal Melt creates deep wet holes.
  - Vortex Mountain raises rideable snow terrain.
- CPU-mirrored spell deformation lets the board descend into holes, climb
  mounds and halfpipe walls, respond to terrain gravity, accelerate on ice,
  and slow in wet slush without stalling the XR frame loop on GPU readback.
- Adaptive GPGPU spell particles with reduced, translucent casting effects so
  newly authored terrain remains visible.
- Endless downhill looping, procedural audio, falling snow, slalom markers,
  desktop controls, optional Quest emulation, and opt-in XR diagnostics.

### Verification

- Physically exercised on Meta Quest 3 over an ADB reverse tunnel.
- Automated validation covers TypeScript, terrain sampling, deformation
  collision, surface physics, XR session policy, input, aiming, camera
  behavior, loop transitions, performance statistics, and production builds.

[0.4.0]: https://github.com/boxwrench/SnowVR/releases/tag/v0.4.0
[0.3.0]: https://github.com/boxwrench/SnowVR/releases/tag/v0.3.0
[0.1.0]: https://github.com/boxwrench/SnowVR/releases/tag/v0.1.0
