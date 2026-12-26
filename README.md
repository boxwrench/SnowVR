![SnowVR Banner](docs/snowvr-banner.png)

# SnowVR ❄️🏂

**SnowVR** is a WebXR snowboarding game about snow you can move. You ride a penguin down a mountain that keeps getting in the way, and you have four powers that reshape it. The snow is simulated on the GPU, and what you see is what you ride. It targets 72 FPS on Meta Quest 3 and also plays in a desktop browser.

**🌐 Play it now:** [`https://boxwrench.github.io/SnowVR/`](https://boxwrench.github.io/SnowVR/)

[![A penguin raises a ramp, freezes powder, blasts a snow wall, carves a gully and flips over a chasm](docs/demo-preview.webp)](https://boxwrench.github.io/SnowVR/demo.mp4)

**▶️ [Watch the 60-second demo](https://boxwrench.github.io/SnowVR/demo.mp4)**, with sound: one run from the summit to the village, using all four powers.

---

## 🎮 Controls

### Meta Quest 3 (WebXR VR)
| Input | Action |
|-------|--------|
| **Left Thumbstick** | Ride and steer |
| **Left Grip / Trigger** | Speed boost (16 → 28 m/s) |
| **In the air** | Left Trigger flips, Left Grip spins; hold to keep turning |
| **Right Controller** | Aim |
| **Right Trigger** | Use your power at once. Sweep up as you pull for a bigger ramp |
| **Right Stick** | Pick a power: up Raise, right Push, down Carve, left Freeze |
| **Hold Right Trigger** | Paint with Carve or Freeze |
| **Right A** | Jump |
| **Right B** | Next power |
| **Left X / Y** | Menu |

### Desktop
| Input | Action |
|-------|--------|
| **WASD / Arrows** | Ride and steer |
| **Space** | Speed boost; in the air, a flip |
| **Q** | In the air, a spin |
| **1 to 4** | Choose a power |
| **Click and drag up** | Cast; a longer drag is bigger. Hold to paint with Carve or Freeze |
| **E / Shift** | Cast from the keyboard |
| **M** | Music on or off |
| **J** | Jump |
| **Escape** | Menu |
| **C** | Orbit camera |

---

## 🏔️ Levels and Stars

Powder Bowl teaches Raise, Pillow Woods teaches Freeze, and Boulder Canyon teaches Push. Reach the village to open the next level. **The Big Mountain** is always open, with every power. Two more levels are on the way.

Each level has three stars: bring home all twelve penguins, land its named trick, and find the hidden mixtape. Progress is saved in your browser.

Stars unlock characters: Tiffany the Arctic Fox (2 stars, fastest), Cody the Snow Hare (4 stars, jumps highest) and Travis the Polar Bear (6 stars, strongest Push), with more to come.

---

## ❄️ The Powers

| Key | Power | What it does | Where you need it |
|-----|-------|--------------|-------------------|
| 1 | **Raise** | Heaves up a ramp | Jump the chasm |
| 2 | **Push** | Blasts a path 24 m long through standing snow | Break the wall |
| 3 | **Carve** | Cuts a banked channel that presses the snow firm | Hold speed in the gully |
| 4 | **Freeze** | Lays fast ice, up to 34 m/s, that also spans gaps | Cross deep powder, bridge the chasm |

Most obstacles have more than one answer. Twelve penguins are stranded on every level. Go near them and they ride along beside you to the village. Their love makes you faster and lifts your jumps, and leaves a trail of light that grows with each one you save.

### Tricks

Get off a ramp and turn over: a flip, a spin, or both at once. Hold the button to keep turning. Land it and the sky fills with stars, hearts and a word or two from the nineties: *BACKFLIP!*, *360 SPIN!*, *DOUBLE TROUBLE!* and, for a flip and a spin together, *STELLAR!*

---

## 🏗️ Technical Architecture

- **WebXR & Quest 3 Native FFR:** Uses Meta Quest Browser's native Fixed Foveated Rendering (`gl.xr.setFoveation(0.5)`) to optimize stereo GPU rendering headroom.
- **Snow Deformation Field:** 1024² ping-pong `RGBA16F` render targets hold depth, raised snow, ice or packed snow, and wetness. A 120 m window of it follows the rider down the run.
- **Rideable Snow:** A CPU copy runs the same rules, so ramps launch you, channels hold you and ice speeds you up.
- **One Baked Course:** A 600 m heightmap holds the ground, drifts, powder depth, and the trees and rocks, for both drawing and riding.
- **3rd-Person VR Chase Rig:** Trailing horizon-stable camera tracking (`<XROrigin>`) following rider position and heading smoothly while preserving free 360° VR head-look.
- **Scenery in Code:** Pines, canyon rock, ice arches, igloos, animals and penguins are built from simple shapes, one draw call for each kind.
- **Sound:** Recorded music and effects, with wind and board noise synthesised from your speed (`src/audio`).
- **Low Sun and Long Shadows:** An 18° sun, blue shade, sunlit peaks, and a heightfield shadow pass that includes everything you carve or raise. All of it resolves from `atmosphereConfig.ts`.
- **Snow That Behaves Like Snow:** Loose piles slide to a natural angle, powder flies off the outside of a turn, and ripples, grain, and sparkle are fixed to the ground.
- **Camera-Following Snowfall:** 1,200 points wrapped toroidally around the viewer, so snowfall density is constant across the whole run.
- **Performance Monitoring:** Optional real-time FPS, frame time (ms), and native FFR diagnostics (`DevOverlay.tsx`). Enable the head-following headset panel only when profiling with `?dev=1`.

---

## 🚀 Getting Started

```bash
# Install dependencies
npm ci

# Start local dev server
npm run dev
```

### Validation Commands
```bash
npm run typecheck   # TypeScript type checking
npm run build       # Production build
npm run validate    # Type checking, unit tests, and production build
npm run test:browser # Plays the built game in a real browser (run after a build)
node tests/browser/perf.mjs # Measures frame cost along the run (run after a build)
```

Physical Meta Quest setup and the native-device test gates are documented in
[`docs/DEVICE_TESTING.md`](docs/DEVICE_TESTING.md).

---

## 🛠️ Tech Stack

* **React 19** & **TypeScript 5.6**
* **Three.js 0.165.0** & **React Three Fiber 9.0**
* **`@react-three/xr` 6.6.30** & **`@react-three/drei`**
* **Vite 6.0**

---

## 💡 Inspiration & Acknowledgments

SnowVR was heavily inspired by the exceptional work of [**Noniv**](https://github.com/Noniv) and their project [**`Noniv/snowflow_demo`**](https://github.com/Noniv/snowflow_demo) (released under the [MIT License](https://github.com/Noniv/snowflow_demo/blob/main/LICENSE)). 

`snowflow_demo` demonstrated state-of-the-art procedural WebGPU snow rendering, multi-channel toroidal FBO deformation, anisotropic slump diffusion, and elemental landscape manipulation without pre-authored texture or mesh assets. SnowVR adapts these concepts into a 3rd-person WebXR VR experience tailored for Meta Quest 3 using Three.js and React Three Fiber.

---

## 🎵 Sound Credits

The music and sound effects are machine-generated: the music with MiniMax-Music3, the effects with Stable Audio 3.

---

## 📜 License

This project is open-source under the [MIT License](LICENSE).
Attribution to [Noniv/snowflow_demo](https://github.com/Noniv/snowflow_demo) (MIT License) for procedural snow deformation and spell design inspiration.
