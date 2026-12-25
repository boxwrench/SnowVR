# SnowVR: Real Snow, Real Powers — Design

Status: stage 1 built. Revised 2026-12-24 after the owner played it in a desktop
browser; the revision is approved. Size: a project, built in three playable
stages.

Items marked **(my call)** were chosen by Claude, not stated by the owner.

## Intent

In the owner's words: "visually surprising, like wow i made real snow", and "feel
like I really have superpowers that have meaningful effect".

The owner agreed that powers should change how you ride, with one avalanche-sized
payoff. Every cast should matter within a second or two, because you are about to
ride on what you made.

After playing stage 1 the owner asked to "vary the enviroment so the spells
actually are needed to traverse", then for "some npcs" and to "make the enviroment
nicers". Powers and the terrain that needs them are therefore built together.

## Goals

1. A first-time player reacts to the snow before being told to do anything.
2. Each power visibly changes the ground and changes the ride that follows.
3. One run has an obstacle for every power, and ends in an avalanche the player
   sets off.
4. It holds 72 fps on Quest 3, with p95 frame time below 13.5 ms (the v0.2 target).

## Non-goals

Score, timer, enemies, multiplayer, more levels, hand tracking without
controllers, and first-person view. (my call)

## Anti-goals

- Powers that look impressive but do not affect the ride.
- Snow that looks good in a still image but moves like a rubber sheet.
- Menus or instructions between the player and the snow.
- Camera motion that makes people sick.

## What exists today

- A 120 m square terrain patch, looped every 80 m behind a whiteout.
- A 1024² GPU texture stores depression, raised snow, ice and wetness. A 257² CPU
  copy (`RideableDeformationField`) lets the rider collide with spell-made shapes.
- Raised snow is capped at 1.8 m (3.2 m when wet), so "Vortex Mountain" makes a
  bump. This is a main reason the powers feel weak.
- The rider's height is set to the ground every frame, so there is no airtime.
- Aiming is a controller ray and casting is a held trigger.

Known defects to fix in stage 1:

- The snow vertex shader does not compile: `fog_vertex` needs `mvPosition`, which
  is never declared. The live site is affected too.
- The E and Shift cast keys do nothing. `App.tsx` passes `e.code` (`KeyE`,
  `ShiftLeft`) to `updateCastingKeys`, which expects `e` and `shift`. Its unit
  test passes because it uses the expected names.
- Jagged spikes can appear around the rider at startup. Cause not yet known.
- A circle shows on the snow, probably the edge of the shader's screen-centre
  detail zone. Confirm, then remove the visible edge.
- The mountain backdrop reads as a smooth white wall.

## Approaches considered

1. **Extend the current Three.js heightfield engine (chosen).** Snow stays a
   surface the board can ride, with chunks, spray and shadows added. Keeps the
   web link and existing tests. The avalanche is staged, not fully simulated.
2. **Particle or voxel snow.** Real fracture, but not realistic at mountain scale
   at 72 fps in a Quest 3 browser.
3. **Rebuild in Unity.** More graphics headroom, but starts over and loses the
   instant web link.

Claude picked the first; the owner left the technical choice open.

## The snow

- **Light:** sun about 15–20 degrees above the horizon, ahead and to one side of
  downhill, so ridges are backlit. Warm sunlight, blue shade. Exposure must leave
  sunlit snow short of pure white so its shape stays readable.
- **Shadows:** a pass marches the combined heightfield toward the sun into a 512²
  texture around the rider. It runs only while the snow is changing or the window
  moves. Terrain made by powers must cast shadows.
- **Surface:** wind ripples and fine grain in world space, faded by distance to
  avoid shimmer. Sparkle depends on view direction, so it moves with the head.
- **Glow:** light passes through thin raised edges and freshly made ridges.
- **Substance:** steep loose snow slides until it reaches a stable angle. Packed
  and frozen snow holds its shape.
- **Spray and chunks:** a powder plume scales with speed and turn sharpness. Big
  casts and hard landings throw a pooled set of tumbling chunks that settle and
  vanish into the surface.

## Riding

- The rider leaves the ground when the ground falls away faster than gravity pulls
  them down, then follows a ballistic arc with light steering.
- Landing quality depends on the angle between travel direction and slope: a clean
  landing keeps speed; a flat one loses speed and throws snow. Nobody crashes out.
- Falling into the chasm gives a powder burst and a restart at its near edge
  within about a second.
- The camera keeps a level horizon and never rolls or shakes. In the air it eases
  back a little and follows height gently.

## Powers

Raise and Push are single gestures: hold the right trigger and move the controller,
and the strength of the movement sets the size. Carve and Freeze are painted: they
keep forming where you aim for as long as you hold. On desktop, hold the left
button (drag to size Raise and Push) or press E. A/B or keys 1–4 still choose
the power, so a gesture is never misread as a different one. (my call)

| Power | Gesture | Snow | Effect on the ride |
|---|---|---|---|
| **Raise** | Sweep up | A ridge up to 6 m heaves out of the slope, shedding chunks | A ramp for real airtime |
| **Push** | Thrust forward | A shockwave flattens and throws snow away | Opens blocked paths; breaks the cornice |
| **Carve** | Hold and aim along the ground | A deep channel with high banks | Banked walls that hold speed in turns |
| **Freeze** | Hold and aim | Snow turns to clear ice; over a gap, an ice ribbon grows | Speed, and a landing strip in mid-air |

Raise, Carve and Freeze grow out of Vortex Mountain, Hydro Stream and Glacier
Trail. Push replaces Thermal Melt. (my call)

- Shapes finish growing within about half a second.
- Rumble rises with the gesture and lands with the snow. Sound does the same.
- The large blue target ring becomes a faint preview of the shape to be made.
- Ramps are lined up with the direction of travel, so a rough aim still works.
- There is no mana or cooldown; the limit is the time you have to react. (my call)

The ice ribbon cannot live in a heightfield because there is air beneath it. It is
a separate strip of segments with its own CPU ride surface, which the rider's
ground check consults alongside the snow.

## The mountain

One continuous authored run with no whiteout. It is about 460 m until stage 3 adds
the cornice and run-out. (my call)

| Metres | Place | Obstacle | Without a power | Ways through |
|---|---|---|---|---|
| 0–70 | Powder bowl among snow-laden pines | none | | |
| 70–125 | Meadow of soft pillows | deep powder | about 2.5 m/s | Freeze a road |
| 150–158 | Canyon mouth, drifted shut | 5 m snow wall | blocked | Push through, or Raise over |
| 180–290 | Canyon with rock walls | three tight bends | walls scrub off your speed | Carve banks |
| 320–342 | Blue glacier with ice arches | 22 m chasm | fall, back in a second | Raise and boost, Freeze a bridge, or both |
| 342–460 | Warm valley with an igloo village | none | | |

- The wall and chasm truly need a power. Powder and bends can be slogged through
  slowly, so nobody is ever stuck.
- The far lip of the chasm is level with the near one, so speed alone never clears it.
- Each obstacle is visible at least 40 m ahead.
- At the village the run ends. Boost, or a short wait, starts it again from the top.
- Slalom gates and the whiteout loop are removed.

**Technique:** a pure height function describes the run and is baked once into a
static texture. The detailed 120 m window follows the rider downhill in steps of four
mesh cells. The snow texture is already copied each step, so scrolling is an offset on
that copy, and the CPU store shifts its rows; no wraparound addressing is needed. The
window never moves sideways. A coarse mesh draws everything outside it. Changes that
leave the window are lost.

## Scenery

- Each place has its own shapes and colour of air: gold bowl, cool blue canyon,
  turquoise glacier, warm valley. Colours blend as you ride; the sun never moves.
- Pines, rocks, ice arches, igloos and flags are instanced low-poly models made in
  code. They stay out of the riding line and cast long shadows on the snow.
- Animals live here and take no part in the game, as the owner asked: reindeer graze
  by the pines, hares dart off when you pass, goats stand on canyon ledges, seals
  lounge by the village, and an eagle circles. They never enter the riding line.
- An ice cave needs a ceiling the snow surface cannot have, so arches overhead give
  that feeling instead. (my call)

## Penguins

Small penguins are stranded at each obstacle. Open the way and they hop in line and
belly-slide down behind you; by the village a dozen are following. (my call)

- They make powers matter to someone, and they teach without text: one is stuck in the
  powder, some stare up at the wall, some peer into the chasm.
- They follow the exact path you rode, jumps included, so they never get lost or stuck.
- They cannot be hurt or lost. If you fall, they wait at the edge with you.
- They cheer big jumps and clean landings. A crowd greets you at the village.
- In stage 3 they race the avalanche with you.
- They are instanced low-poly models. The player's own model is 29,600 triangles and
  has no skeleton, so a crowd of copies would be too heavy for a Quest and could not
  move its wings.

## Music and sound

- Recorded files made for this game: MiniMax-Music3 for the music, Stable Audio 3 for
  effects. The wind and board sounds stay synthesised because they follow your speed.
- One looping track for the ride cross-fades to a second at the village.
- M mutes the music. Nothing plays before the first key press, click or VR entry.
- The music model's licence requires a visible note that its output is
  machine-generated; the start panel and README carry it.
- All audio together stays under 3 MB, and the game plays normally if it fails to load.

## The avalanche

It is staged for spectacle and reliability:

- Cracks race along the ridge, there is a half-second hush, then the slab drops.
- A moving front raises and roughens the snow in both the GPU and CPU stores, so
  the rider really is carried by it.
- Tumbling chunks and soft powder clouds hide the front's leading edge.
- Its speed adapts to stay near the rider: always close, never unfair. Being caught
  carries the rider along instead of ending the run.
- If the player never breaks the cornice, it breaks as they pass beneath it.

## Structure

- Rider physics moves from `SnowSurferController` into a pure, tested module.
- One shape definition feeds both GPU and CPU stores, so what you see and what you
  ride cannot drift apart. A test compares the CPU result with a GPU readback.
- Powers, gestures, the course, the ice ribbon and the avalanche are separate
  modules that communicate through shape definitions.
- No per-frame allocations, as established in v0.2.

## Stages

Each stage is playable and is checked in a headset before the next begins.

1. **Real snow (built):** the defects above, light, shadows, surface and spray.
2. **Powers and the run:** airtime, the four powers, the ice ribbon, the 460 m run,
   scenery and penguins.
3. **The avalanche:** cornice, slide, run-out and ending.

## Checking it works

- A browser test loads the real game and fails on any shader or console error. This
  would have caught the invisible snow.
- Fixed-viewpoint screenshots of each stage are looked at, not merely generated.
- Unit tests cover launch, landing, gestures, shapes, window movement and the
  avalanche's pacing.
- A simulated rider attempts every obstacle without a power, and must fail or crawl,
  then with each listed solution, and must pass.
- Frame time is measured on a Quest 3 using the existing `?dev=1` panel. Claude
  cannot do this part; the owner or another headset user must.

If a stage misses the frame budget, reduce in this order: spray, trees, powder cloud count,
chunk count, shadow resolution, sparkle detail. Keep the size of the powers.

## Left to the builder

Exact colours, curves, gesture thresholds, chunk counts and course shape, all tuned
by playing within the limits above.
