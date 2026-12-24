# SnowVR: Real Snow, Real Powers — Design

Status: awaiting approval. Size: a project, built in four playable stages.

Items marked **(my call)** were chosen by Claude, not stated by the owner.

## Intent

In the owner's words: "visually surprising, like wow i made real snow", and "feel
like I really have superpowers that have meaningful effect".

The owner agreed that powers should change how you ride, with one avalanche-sized
payoff. Every cast should matter within a second or two, because you are about to
ride on what you made.

## Goals

1. A first-time player reacts to the snow before being told to do anything.
2. Each power visibly changes the ground and changes the ride that follows.
3. One short run needs every power and ends in an avalanche the player sets off.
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

Hold the right trigger and move the controller. The strength of the movement sets
the size. On desktop, hold the left button and drag. A/B or keys 1–4 still choose
the power, so a gesture is never misread as a different one. (my call)

| Power | Gesture | Snow | Effect on the ride |
|---|---|---|---|
| **Raise** | Sweep up | A ridge up to 6 m heaves out of the slope, shedding chunks | A ramp for real airtime |
| **Push** | Thrust forward | A shockwave flattens and throws snow away | Opens blocked paths; breaks the cornice |
| **Carve** | Drag along the ground | A deep channel with high banks | Banked walls that hold speed in turns |
| **Freeze** | Sweep sideways | Snow turns to clear ice; over a gap, an ice ribbon grows | Speed, and a landing strip in mid-air |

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

One continuous authored run of about 900 m with no whiteout. (my call)

1. **Powder bowl:** open and safe. The snow makes its first impression here.
2. **The wall:** a drift blocks the way. Push through it, or Raise a ramp over it.
3. **The chasm:** too wide to jump unaided. Raise to launch, Freeze to land.
4. **The gully:** tight bends where Carve builds banks that keep speed up.
5. **The cornice:** Push breaks an overhanging ridge and the slope lets go.
6. **The run-out:** ride the avalanche down to a wide valley. Look back and see the
   mountain you changed, then choose to ride again.

Slalom gates are removed. Real peaks replace the backdrop rings.

**Technique:** a pure height function describes the whole run. The detailed 120 m
window follows the rider in whole-cell steps, and both snow stores use wraparound
addressing, clearing rows as they enter. A coarse mesh draws the rest of the run.
Changes that leave the window are lost, except for the large shapes, which are
kept in a list so they still appear from the valley.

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

1. **Real snow:** the defects above, light, shadows, surface and spray.
2. **Real powers:** airtime, the four powers, gestures and the ice ribbon, tried in
   the existing patch.
3. **The mountain:** the continuous run and its first four sections.
4. **The avalanche:** cornice, run-out and ending.

## Checking it works

- A browser test loads the real game and fails on any shader or console error. This
  would have caught the invisible snow.
- Fixed-viewpoint screenshots of each stage are looked at, not merely generated.
- Unit tests cover launch, landing, gestures, shapes, window movement and the
  avalanche's pacing.
- Frame time is measured on a Quest 3 using the existing `?dev=1` panel. Claude
  cannot do this part; the owner or another headset user must.

If a stage misses the frame budget, reduce in this order: powder cloud count,
chunk count, shadow resolution, sparkle detail. Keep the size of the powers.

## Left to the builder

Exact colours, curves, gesture thresholds, chunk counts and course shape, all tuned
by playing within the limits above.
