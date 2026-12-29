# Meta Quest 3 and WebXR Device Testing

## Desktop browser

```bash
npm run dev
```

Open `http://localhost:5174/SnowVR/`.

- Normal development uses the desktop camera and controls.
- Add `?emulate=1` to opt into the IWER Quest 3 emulator when native immersive VR is unavailable.
- Add `?dev=1` to show the tuning UI and render-loop diagnostics.
- Both flags can be combined: `?emulate=1&dev=1`.

The emulator is disabled by default and is never force-installed over a browser that already provides immersive WebXR.

## Physical Quest over USB

1. Enable Developer Mode for the headset in the Meta Horizon mobile app.
2. Connect the Quest by USB, put on the headset, and accept the USB debugging prompt. Select the persistent authorization option if appropriate for the development computer.
3. Confirm that `adb devices -l` reports the headset as `device`, not `unauthorized`.
4. Start the development server and reverse the port:

   ```bash
   npm run dev
   adb reverse tcp:5174 tcp:5174
   ```

5. In Meta Quest Browser, open `http://localhost:5174/SnowVR/` and select **Enter VR**.

Use the URL without query parameters for normal play testing. Add `?dev=1` only
while profiling: it enables a head-following XR diagnostics panel that can
intentionally occupy part of the field of view. The panel reports measurements
from the actual XR render loop, including average and p95 frame time, session
refresh rate, foveation, and projection-layer dimensions.

The reverse tunnel belongs to the active ADB server and may disappear if that
server restarts. If the page stops loading, verify both ends before changing the
application:

```bash
curl http://localhost:5174/SnowVR/
adb reverse --list
adb reverse tcp:5174 tcp:5174
```

`adb reverse --list` should include `tcp:5174 tcp:5174`.

## Playtest mode

Open <https://boxwrench.github.io/SnowVR/?test> and bookmark it in the headset. Every level,
character and power is open, and no progress is saved, so the stars earned in the ordinary game are safe.

- **Levels**, then a level, lists the places in it: each jump, gap, wall, bend and river, the hidden
  mixtape and the village. Choosing one sets the rider down a short run-up before it, with the power
  it needs in hand.
- X or Y while riding opens that list again, without leaving VR.
- **Show numbers** turns the frame-time panel on and off while riding.

### Snow lab

**Snow lab**, on the Levels page and each level's list, switches on ideas for better snow. Try them one
at a time, then together. While riding, press in the **right stick** (or B on a keyboard) to flip
between today's snow (A) and the mix (B). A sign shows which is in view and the mean frame time of
each. It stays up when numbers are shown.

- A headset holds every frame to its refresh rate, about 13.9 ms at 72 Hz, so an effect it can afford
  adds nothing to the frame time. A higher number on B means frames are being missed.
- "Drawing" is the graphics chip's own time. It appears only if the headset's browser reports it.
- `?test&snow=powder` arrives with one on. The names are `powder`, `glints`, `drift`, `glow` and `all`.
- `node tests/browser/snowLab.mjs` compares the cost of each on this computer; `PICTURES=1` takes pictures.

![Today's snow on the left; billowing powder, rainbow glints, blowing snow, glowing walls and all four on the right](stills/snow-lab.jpg)

The places are listed in `src/levels/spots.ts`. A test fails if a course gains a feature that no
place leads to.

## Controller gate

Verify these interactions with both controllers awake:

- Left thumbstick steers and drives forward/backward.
- Left trigger, left grip, or Space boosts.
- In the air, a fresh pull of the left trigger flips and the left grip spins. Only the rider turns, never the view.
- Pulling the right trigger casts Raise or Push at once. Sweeping up while it is
  held makes the ramp bigger. Riding alone never casts.
- Holding the right trigger paints with Carve and Freeze.
- Flicking the right stick picks a power: up Raise, right Push, down Carve, left
  Freeze. B steps to the next one. Powers not learned yet are skipped.
- A jumps. Pressing just before landing counts.
- X or Y opens the menu, which floats in front: point and pull the right trigger.
- With Comfort set to Smooth, the view turns gently behind the rider and stays still
  while weaving. Blink holds still, then moves behind the rider in a soft white blink.
  Steady always faces down the mountain.
- The view fades briefly when a fallen rider is put back.
- The outline on the snow shows where the cast will land.
- Casting produces throttled right-controller haptics.
- Disconnecting or ending the XR session clears casting state.

## Snow gate

- Snow, board trails, and raised shapes are visible in both eyes.
- Sparkle and ripples stay fixed to the ground while the head moves.
- Shadows follow newly raised snow without flicker.
- Powder leaves the outside of a turn and never hides the view ahead.
- With `?dev=1`, p95 frame time stays below 13.5 ms while riding and casting. If
  it does not, reduce in this order: spray count, shadow resolution, sparkle.

## Native Quest verification

Last physically verified on Meta Quest 3 on July 29, 2026, before the powers
and the run existed:

- immersive stereo rendering enters without a black frame;
- board movement produces persistent snow carving and raised berms;
- the right controller aims the ground reticle and casts elemental effects;
- A and B changed the active spell (A has since become jump);
- the normal play URL does not show the FPS diagnostics panel.

These behaviors specifically exercise the offscreen snow-deformation and
particle-compute passes while WebXR is presenting, so they should be repeated
after Three.js, React Three Fiber, or WebXR integration upgrades.

## Run gate

Ride from the start to the village without help from anyone who knows the game:

- each obstacle is understood without an explanation, and can be passed;
- jumps, landings and falls are comfortable;
- callouts pop up over the way ahead, are easy to read in both eyes, and never block the view;
- in The Snow Monster, the shadow, the wave at the edges and the controller pulses feel exciting but not frightening or uncomfortable, and the roar is not too loud;
- in Boulder Canyon, rolling boulders are seen in time to Push or dodge, and being slowed by one is comfortable;
- in Glacier Gulch, the ice is easy to see, sliding wide and riding a groove are comfortable, and the northern lights do not distract;
- stranded penguins join when the rider goes near and follow over jumps;
- music, effects and the village cheer are heard, and none is too loud;
- reaching the end fades out and restarts without a camera snap.

The owner has played The Big Mountain on a Quest 3 in December 2026 and found it smooth.
The characters after Kelly, Boulder Canyon, Glacier Gulch and The Snow Monster have not been checked in a headset yet.

## Desktop measurements

`node tests/browser/perf.mjs`, December 25, 2026, on The Big Mountain, hardware GPU at 1280 x 720,
one eye, casting while riding. These numbers do not replace a headset check:
a Quest is much slower and draws two eyes.

| Place | Script time, median | p95 | Draw calls | Triangles |
| --- | ---: | ---: | ---: | ---: |
| Bowl | 0.3 ms | 0.8 ms | 39 | 354,009 |
| Powder | 0.3 ms | 0.6 ms | 40 | 354,123 |
| Wall | 0.3 ms | 0.6 ms | 39 | 354,121 |
| Canyon | 0.3 ms | 0.6 ms | 40 | 354,123 |
| Chasm | 0.3 ms | 0.6 ms | 40 | 354,153 |
| Glacier | 0.3 ms | 0.6 ms | 40 | 354,123 |
| Village | 0.3 ms | 0.6 ms | 40 | 354,101 |

Boulder Canyon (`LEVEL=canyon`) is much the same: 0.4 ms median, 0.9 ms p95, 41 draw
calls and 362,409 triangles at most. Glacier Gulch (`LEVEL=glacier`): 0.4 ms median, 1.0 ms p95,
40 draw calls and 346,021 triangles at most.

Limits: p95 script time 4 ms, 60 draw calls, 450,000 triangles.

## Performance soak

For a release candidate, run a ten-minute native Quest session with representative steering, boost, and casting. At 72 Hz, watch the in-headset `?dev=1` panel for sustained frame pacing and inspect browser/ADB logs for WebGL, WebXR, or out-of-memory errors.

## Same-network testing

WebXR requires a secure context except for localhost. For testing without ADB reverse, serve the app over HTTPS with a trusted certificate and open the computer's HTTPS address from the headset. A raw LAN HTTP address is not sufficient for immersive WebXR.
