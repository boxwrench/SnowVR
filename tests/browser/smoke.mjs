/**
 * Loads the built game in a real browser and fails on any page or shader error.
 *
 * Unit tests cannot compile GLSL, so v0.2.0 shipped with a snow shader that
 * never linked and every test passing. This is the check that would have
 * caught it.
 *
 *   npm run build && npm run test:browser
 *   SNOWVR_GPU=1 npm run test:browser   # hardware GPU instead of SwiftShader
 */
import { mkdir } from 'node:fs/promises'
import { availableParallelism } from 'node:os'
import { chromium } from 'playwright'
import { preview } from 'vite'

const USE_GPU = process.env.SNOWVR_GPU === '1'
const SHOT_DIR = `.review-tmp/stage2/${USE_GPU ? 'gpu' : 'software'}`
// Software rendering spreads over several cores per page; too many pages starve each other.
const PARALLEL_PAGES = USE_GPU ? 8 : Math.max(1, Math.floor(availableParallelism() / 5))
// A smaller frame keeps software rendering quick; the checks are proportional.
const VIEWPORT = USE_GPU ? { width: 960, height: 540 } : { width: 480, height: 270 }
const GPU_ARGS = USE_GPU
  ? ['--use-angle=vulkan', '--enable-features=Vulkan', '--enable-gpu', '--ignore-gpu-blocklist']
  : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

const casting = (page) => page.getAttribute('.app-container', 'data-casting')

/**
 * Luminance spread of the snow: the lower half of the frame, minus the middle
 * where the rider and aim marker sit. Decoded in the page to avoid a PNG
 * dependency.
 */
async function snowLuminance(page, png) {
  return page.evaluate(async (base64) => {
    const image = new Image()
    image.src = `data:image/png;base64,${base64}`
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    const context = canvas.getContext('2d')
    context.drawImage(image, 0, 0)
    const { data, width, height } = context.getImageData(0, 0, image.width, image.height)
    const values = []
    for (let y = Math.floor(height * 0.5); y < height; y += 2) {
      for (let x = 0; x < width; x += 2) {
        if (x > width * 0.35 && x < width * 0.65) continue
        const i = (y * width + x) * 4
        values.push({
          light: 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2],
          warmth: data[i] - data[i + 2],
        })
      }
    }
    values.sort((a, b) => a.light - b.light)
    const at = (fraction) => values[Math.floor((values.length - 1) * fraction)]
    const sunlit = values.slice(Math.floor(values.length * 0.8))
    const warmth = sunlit.reduce((sum, value) => sum + value.warmth, 0) / sunlit.length
    return { p5: Math.round(at(0.05).light), p95: Math.round(at(0.95).light), warmth: Math.round(warmth) }
  }, png.toString('base64'))
}

/** Checks run against the finished screenshot, after the overlays are hidden. */
const IMAGE_CHECKS = {
  async ride(page, png) {
    const { p5, p95, warmth } = await snowLuminance(page, png)
    console.log(`  ride snow luminance: p5 ${p5}, p95 ${p95}, warmth ${warmth}`)
    assert(p95 >= 225, `sunlit snow is too dull to read as white: p95 ${p95}`)
    assert(warmth <= 7, `sunlit snow is beige, not white: red exceeds blue by ${warmth}`)
    assert(p95 <= 245, `sunlit snow is blown out: p95 luminance ${p95}`)
    assert(p95 - p5 >= 50, `snow is too flat to read: spread ${p95 - p5}`)
  },
}

/** Real time allowed for one wait; GitHub's machines simulate about a tenth of real speed. */
const SLOWEST = 120000

/** Waits for simulated time, so a slow software renderer plays the same scene. */
async function play(page, seconds) {
  const end = await page.evaluate((s) => window.__snowvr.gameTime() + s, seconds)
  await page.waitForFunction((t) => window.__snowvr.gameTime() >= t, end, { timeout: SLOWEST })
}

/**
 * Waits for the rider to pass z (or, without z, to leave the ground). The limit
 * is simulated time: a slow machine needs longer, a stuck rider still fails.
 */
async function rideUntil(page, z, seconds) {
  const end = await page.evaluate((s) => window.__snowvr.gameTime() + s, seconds)
  const result = await page.waitForFunction(([z, end]) => {
    const { position, grounded } = window.__snowvr.rider()
    if (z === null ? !grounded : position[2] > z) return 'there'
    return window.__snowvr.gameTime() > end && `z ${position[2].toFixed(1)}`
  }, [z, end], { timeout: SLOWEST })
  const outcome = await result.jsonValue()
  assert(outcome === 'there', `the rider should ${z === null ? 'take off' : `pass z ${z}`} within ${seconds} s of play, but is at ${outcome}`)
}

async function hold(page, key, seconds) {
  await page.keyboard.down(key)
  await play(page, seconds)
}

/** Software rendering simulates slowly; drift per step is the same either way. */
const SETTLE_SECONDS = USE_GPU ? 30 : 5
/** The mesh and the rider both sample the snow at this spacing. */
const CELL = 0.46875

/**
 * Casts a power down the run from (0, z) and compares what is drawn with what
 * is ridden at every mesh vertex around it, long after the cast.
 */
async function assertShapesAgree(page, kind, z) {
  await page.evaluate(([kind, z]) => window.__snowvr.cast(kind, 0, z, 0, 1), [kind, z])
  await play(page, 0.8)
  const gaps = await page.evaluate(([z, cell, seconds]) => {
    window.__snowvr.settle(seconds)
    const samples = []
    for (let row = Math.floor((z - 2) / cell); row * cell < z + 26; row += 2) {
      for (let column = -12; column <= 12; column += 2) {
        samples.push(window.__snowvr.sampleSnow(column * cell, row * cell))
      }
    }
    const difference = samples.map(({ gpu, cpu }) => Math.abs(gpu - cpu))
    const heights = samples.map(({ cpu }) => cpu)
    return {
      worst: Math.max(...difference),
      mean: difference.reduce((sum, value) => sum + value, 0) / difference.length,
      highest: Math.max(...heights),
      lowest: Math.min(...heights),
    }
  }, [z, CELL, SETTLE_SECONDS])
  console.log(`  ${kind} after ${SETTLE_SECONDS} s: worst gap ${gaps.worst.toFixed(2)} m, mean ${gaps.mean.toFixed(3)} m, from ${gaps.lowest.toFixed(1)} to ${gaps.highest.toFixed(1)} m`)
  assert(gaps.worst < 0.35 && gaps.mean < 0.1, 'seen and ridden snow disagree')
  return gaps
}

/** Mean colour of a small square around a point given in frame fractions. */
async function patchColor(page, png, [u, v]) {
  return page.evaluate(async ([base64, u, v]) => {
    const image = new Image()
    image.src = `data:image/png;base64,${base64}`
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    const context = canvas.getContext('2d')
    context.drawImage(image, 0, 0)
    const size = 8
    const { data } = context.getImageData(u * image.width - size / 2, v * image.height - size / 2, size, size)
    const sum = [0, 0, 0]
    for (let i = 0; i < data.length; i += 4) for (let c = 0; c < 3; c += 1) sum[c] += data[i + c]
    return sum.map((value) => Math.round(value / (size * size)))
  }, [png.toString('base64'), u, v])
}

const SCENARIOS = {
  async start(page) {
    await play(page, 1.5)
  },
  async ride(page) {
    await hold(page, 'w', 2)
  },
  async turn(page) {
    await hold(page, 'w', 1.4)
    await hold(page, 'a', 0.5)
  },
  /** What the player sees and what the board rides must be the same shape. */
  async raise(page) {
    const { highest } = await assertShapesAgree(page, 'raise', 14)
    assert(highest > 5, `a full ramp should stand over 5 m, not ${highest}`)
  },
  async push(page) {
    await page.evaluate(() => window.__snowvr.teleport(0, 132))
    await play(page, 0.3)
    const { lowest } = await assertShapesAgree(page, 'push', 143)
    assert(lowest < -4.5, `the wall should be cut to its floor, not ${lowest}`)
  },
  async carve(page) {
    await page.evaluate(() => [16, 12, 8].forEach((z) => window.__snowvr.cast('carve', 0, z, 0, 1)))
    const { highest, lowest } = await assertShapesAgree(page, 'carve', 4)
    assert(highest > 1.2 && lowest < -1.5, 'a channel needs a floor and banks')
  },
  /** Ice is a route to follow, so it has to stand out from snow. */
  async ice(page) {
    await page.evaluate(() => [18, 14, 10, 6].forEach((z) => window.__snowvr.cast('freeze', 0, z, 0, 1)))
    await page.mouse.move(VIEWPORT.width * 0.1, VIEWPORT.height * 0.95)
    await play(page, 1)
    const spots = await page.evaluate(() => [
      window.__snowvr.screenPosition(1.3, 12),
      window.__snowvr.screenPosition(4, 12),
    ])
    await page.addStyleTag({ content: '.overlay-panel{opacity:0!important}' })
    const png = await page.screenshot()
    const [ice, snow] = [await patchColor(page, png, spots[0]), await patchColor(page, png, spots[1])]
    const distance = Math.hypot(...ice.map((value, c) => value - snow[c]))
    console.log(`  ice rgb ${ice}, snow rgb ${snow}, difference ${distance.toFixed(0)}`)
    assert(distance >= 90, 'ice is hard to tell from snow')
  },
  /** The Quest browser drops the WebGL context when the headset sleeps. */
  async recover(page) {
    const target = [0, 22]
    await page.evaluate(() => window.__snowvr.cast('raise', 0, 14, 0, 1))
    await play(page, 0.8)
    const before = await page.evaluate(([x, z]) => window.__snowvr.sampleSnow(x, z), target)
    assert(before.cpu > 0.5, 'expected a mountain before losing the context')
    await page.evaluate(async () => {
      const extension = document.querySelector('canvas').getContext('webgl2').getExtension('WEBGL_lose_context')
      const settle = () => new Promise((resolve) => setTimeout(resolve, 300))
      extension.loseContext()
      await settle()
      extension.restoreContext()
      await settle()
    })
    await page.waitForFunction(() => window.__snowvr?.gameTime() > 0.2, null, { timeout: 30000 })
    const after = await page.evaluate(([x, z]) => window.__snowvr.sampleSnow(x, z), target)
    assert(Math.abs(after.gpu) < 0.3 && Math.abs(after.cpu) < 0.3,
      `snow should reset together: seen ${after.gpu}, ridden ${after.cpu}`)
  },
  /** A shape must survive the window sliding past it after the snow has gone idle. */
  async scroll(page) {
    const target = [0, 22]
    await page.evaluate(() => window.__snowvr.cast('raise', 0, 14, 0, 1))
    await play(page, 0.8)
    const sample = () => page.evaluate(([x, z]) => {
      const samples = []
      for (let offset = -4; offset <= 4; offset += 0.5) samples.push(window.__snowvr.sampleSnow(x + offset, z))
      return samples
    }, target)
    // Leaves the simulation suspended, so only the scroll itself can move snow.
    await play(page, 0.1)
    await page.evaluate(() => window.__snowvr.settle(4))
    const before = await sample()
    await page.evaluate(() => window.__snowvr.teleport(0, 32))
    await play(page, 0.4)
    const after = await sample()
    const moved = Math.max(...after.map((s, i) => Math.max(Math.abs(s.gpu - before[i].gpu), Math.abs(s.cpu - before[i].cpu))))
    const tallest = Math.max(...after.map((s) => s.gpu))
    console.log(`  after scrolling: shape changed by ${moved.toFixed(3)} m, tallest ${tallest.toFixed(2)} m`)
    assert(tallest > 0.5, 'the shape vanished when the window moved')
    assert(moved < 0.02, 'the shape changed when the window moved')
  },
  /** The wall must hold in the real game, not only in the physics tests. */
  async wall(page) {
    await page.evaluate(() => window.__snowvr.teleport(0, 134))
    await page.keyboard.down(' ')
    await hold(page, 'w', 3)
    const { position, speed } = await page.evaluate(() => window.__snowvr.rider())
    console.log(`  at the wall: z ${position[2].toFixed(1)}, speed ${speed.toFixed(1)}`)
    assert(position[2] > 144 && position[2] < 152, `the wall should stop the rider, z = ${position[2]}`)
  },
  /** Off a ramp, one tap in the air is a trick, and landing it is praised. */
  async trick(page) {
    await page.evaluate(() => window.__snowvr.teleport(0, 6))
    await page.evaluate(() => window.__snowvr.cast('raise', 0, 26, 0, 0.8))
    await play(page, 0.5)
    await page.keyboard.down('w')
    await page.waitForFunction(() => {
      const { grounded, position } = window.__snowvr.rider()
      return !grounded && position[2] > 26
    }, null, { timeout: SLOWEST })
    await page.keyboard.down('q')
    await play(page, 0.1)
    await page.keyboard.up('q')
    await page.waitForFunction(() => window.__snowvr.rider().grounded, null, { timeout: SLOWEST })
    await play(page, 0.1)
    const callout = await page.evaluate(() => window.__snowvr.callout())
    await page.keyboard.up('w')
    assert(callout === '360 SPIN!', `a landed spin should be praised, not ${callout}`)
  },
  /** Riding into the chasm: airborne, then back at the near edge. */
  async chasm(page) {
    await page.evaluate(() => window.__snowvr.teleport(0, 306))
    await page.keyboard.down('w')
    await rideUntil(page, null, 8)
    await page.keyboard.up('w')
    await play(page, 3.2)
    const { position, grounded } = await page.evaluate(() => window.__snowvr.rider())
    console.log(`  after the chasm: z ${position[2].toFixed(1)}, grounded ${grounded}`)
    assert(grounded && position[2] > 300 && position[2] < 320, 'the rider should be back at the near edge')
  },
  /** Freeze, held from before the edge, carries the rider over the chasm. */
  async bridge(page) {
    await page.evaluate(() => window.__snowvr.teleport(0, 306))
    await page.keyboard.press('4')
    await page.mouse.move(VIEWPORT.width * 0.5, VIEWPORT.height * 0.5)
    await page.keyboard.down('e')
    await play(page, 0.3)
    await page.keyboard.down('w')
    await rideUntil(page, 331, 8)
    await page.screenshot({ path: `${SHOT_DIR}/bridgeMiddle.png` })
    await rideUntil(page, 346, 8)
    const { position, grounded } = await page.evaluate(() => window.__snowvr.rider())
    console.log(`  over the bridge: z ${position[2].toFixed(1)}, grounded ${grounded}`)
  },
  /** Going near stranded penguins brings them along. */
  async rescue(page) {
    await page.evaluate(() => window.__snowvr.teleport(0, 70))
    await play(page, 0.3)
    assert(await page.evaluate(() => window.__snowvr.followers()) === 0, 'nobody is rescued yet')
    for (const z of [90, 104, 113]) {
      await page.evaluate((to) => window.__snowvr.teleport(0, to), z)
      await play(page, 0.2)
      const callout = await page.evaluate(() => window.__snowvr.callout())
      assert(callout === 'BFFs 4EVER!', `new friends should be called out, not ${callout}`)
    }
    await hold(page, 'w', 1.5)
    const followers = await page.evaluate(() => window.__snowvr.followers())
    assert(followers === 3, `three penguins should follow, not ${followers}`)
  },
  /** The whole dozen arrives, and the village turns out to meet them. */
  async village(page) {
    await page.evaluate(() => window.__snowvr.teleport(0, 414))
    await hold(page, 'w', 1.8)
    const followers = await page.evaluate(() => window.__snowvr.followers())
    assert(followers === 12, `a dozen penguins should follow, not ${followers}`)
    const love = await page.evaluate(() => window.__snowvr.love())
    assert(love > 0.7, `their love should be nearly full by now, not ${love.toFixed(2)}`)
  },
  /** Every file loads, casting is heard, and M silences only the music. */
  async sound(page) {
    const sounds = () => page.evaluate(() => window.__snowvr.sounds())
    assert((await sounds()).state === 'locked', 'nothing may play before the player acts')
    await page.keyboard.press('1')
    await page.waitForFunction(() => window.__snowvr.sounds().ready === 15, null, { timeout: 30000 })
    assert((await sounds()).state === 'running', 'sound should be running')
    assert((await sounds()).music.ride > 0, 'music should play')
    await page.keyboard.press('e')
    await play(page, 0.5)
    assert((await sounds()).started > 0, 'a cast should be heard')
    await page.keyboard.press('m')
    assert((await sounds()).music.ride === 0, 'M should silence the music')
  },
  /** The snow answers the key itself, not its release; losing the window lets go. */
  async cast(page) {
    await hold(page, 'e', 0.4)
    assert(await casting(page) === 'true', `holding E should cast, data-casting=${await casting(page)}`)
    const { highest } = await snowAhead(page)
    assert(highest > 2, `a ramp should stand while E is still down, tallest ${highest}`)
    await page.evaluate(() => window.dispatchEvent(new Event('blur')))
    await page.keyboard.up('e')
    await play(page, 0.3)
    assert(await casting(page) === 'false', 'losing focus should stop casting')
    await page.keyboard.press('2')
    await page.keyboard.press('e')
    await play(page, 0.6)
    // Down the middle: the ramp is a little wider than the way Push clears.
    const { middle } = await snowAhead(page)
    assert(middle < 0.5, `a tap of Push should open the ramp, tallest ${middle}`)
  },
}

/** Extremes of the snow the rider would meet straight ahead. */
async function snowAhead(page) {
  return page.evaluate(() => {
    const [x, , z] = window.__snowvr.rider().position
    const samples = []
    for (let ahead = 2; ahead < 34; ahead += 0.5) {
      for (const side of [-3, 0, 3]) samples.push(window.__snowvr.sampleSnow(x + side, z + ahead))
    }
    return {
      highest: Math.max(...samples.map(({ cpu }) => cpu)),
      middle: Math.max(...samples.filter((_, i) => i % 3 === 1).map(({ cpu }) => cpu)),
      lowest: Math.min(...samples.map(({ cpu }) => cpu)),
      ice: Math.max(...samples.map(({ ice }) => ice)),
    }
  })
}

/** Share of the frame that is burnt out to pure white. */
async function whiteShare(page) {
  const png = await page.screenshot()
  return page.evaluate(async (base64) => {
    const image = new Image()
    image.src = `data:image/png;base64,${base64}`
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    const context = canvas.getContext('2d')
    context.drawImage(image, 0, 0)
    const { data } = context.getImageData(0, 0, image.width, image.height)
    let white = 0
    for (let i = 0; i < data.length; i += 4) {
      if (Math.min(data[i], data[i + 1], data[i + 2]) >= 252) white += 1
    }
    return white / (data.length / 4)
  }, png.toString('base64'))
}

/** Each power as a player uses it: key, mouse drag, and the snow that results. */
const PLAYED = {
  Raise: ['1', ({ highest }) => highest > 4],
  Push: ['2', ({ lowest }) => lowest < -0.1],
  Carve: ['3', ({ lowest, highest }) => lowest < -1.4 && highest > 0.8],
  Freeze: ['4', ({ ice }) => ice > 0.9],
}
// Input does not depend on the renderer, so software covers it with `cast` alone.
for (const [name, [key, worked]] of USE_GPU ? Object.entries(PLAYED) : []) {
  SCENARIOS[`play${name}`] = async (page) => {
    await page.keyboard.press(key)
    await page.mouse.move(VIEWPORT.width * 0.5, VIEWPORT.height * 0.62)
    await play(page, 0.1)
    await page.mouse.down()
    await page.mouse.move(VIEWPORT.width * 0.5, VIEWPORT.height * 0.62 - 200, { steps: 6 })
    await play(page, 0.3)
    const white = await whiteShare(page)
    await page.screenshot({ path: `${SHOT_DIR}/impact${name}.png` })
    // A full sweep casts by itself, without waiting for the button.
    await play(page, 0.5)
    const swept = await snowAhead(page)
    assert(worked(swept), `${name} should not wait for the button to come up`)
    await page.mouse.up()
    await play(page, 0.7)
    const snow = await snowAhead(page)
    console.log(`  ${name}: ${JSON.stringify(snow, (_, v) => (typeof v === 'number' ? +v.toFixed(2) : v))}, pure white ${(white * 100).toFixed(1)}%`)
    assert(worked(snow), `${name} did not do its job`)
    assert(white < 0.05, `${name} burns out ${(white * 100).toFixed(0)}% of the view`)
  }
}

/** Fixed viewpoints along the run, to be opened and looked at. */
// They are for the eye, so the slow software renderer skips them.
for (const z of !USE_GPU ? [] : [20, 86, 100, 137, 172, 235, 309, 345, 420]) {
  SCENARIOS[`view${z}`] = async (page) => {
    await page.evaluate((to) => window.__snowvr.teleport(window.__snowvr.lineAt(to), to), z)
    await play(page, 0.6)
  }
}

/**
 * The course played with real keys: steering for the riding line, and using a
 * power between two distances. In four parts, which run at the same time.
 */
const LEGS = {
  Powder: { from: 60, to: 128, key: '4', hold: [62, 122], look: 95 },
  Wall: { from: 126, to: 176, key: '2', hold: [130, 131], look: 150 },
  Gully: { from: 176, to: 296, key: '3', hold: [178, 284], look: 235 },
  Village: { from: 292, to: 455, key: '1', hold: [294, 295], look: 326 },
}
for (const [name, leg] of USE_GPU ? Object.entries(LEGS) : []) {
  SCENARIOS[`run${name}`] = async (page) => {
    await page.evaluate(({ from }) => window.__snowvr.teleport(window.__snowvr.lineAt(from), from), leg)
    await page.keyboard.press(leg.key)
    await page.mouse.move(VIEWPORT.width * 0.5, VIEWPORT.height * 0.5)
    const started = await page.evaluate(() => window.__snowvr.gameTime())
    await page.evaluate(({ hold }) => {
      const down = {}
      const key = (k, code, on) => {
        if (Boolean(down[k]) === on) return
        down[k] = on
        window.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { key: k, code }))
      }
      const steer = () => {
        const { position: [x, , z], heading, speed } = window.__snowvr.rider()
        const ahead = 8 + speed * 0.35
        const off = Math.atan2(window.__snowvr.lineAt(z + ahead) - x, ahead) - heading
        key('w', 'KeyW', true)
        key(' ', 'Space', true)
        key('a', 'KeyA', off > 0.06)
        key('d', 'KeyD', off < -0.06)
        key('e', 'KeyE', z >= hold[0] && z < hold[1])
        requestAnimationFrame(steer)
      }
      steer()
    }, leg)
    const reach = async (z) => {
      try {
        await page.waitForFunction((to) => window.__snowvr.rider().position[2] >= to, z, { timeout: 20000 })
      } catch {
        await page.screenshot({ path: `${SHOT_DIR}/stuck${name}.png` })
        const rider = await page.evaluate(() => window.__snowvr.rider())
        throw new Error(`never reached z = ${z}: ${JSON.stringify(rider)}`)
      }
    }
    await reach(leg.look)
    await page.screenshot({ path: `${SHOT_DIR}/look${name}.png` })
    await reach(leg.to)
    const seconds = await page.evaluate((from) => window.__snowvr.gameTime() - from, started)
    console.log(`  ${name}: ${leg.to - leg.from} m in ${seconds.toFixed(1)} s`)
  }
}

async function runScenario(browser, baseUrl, name, act) {
  const page = await browser.newPage({ viewport: VIEWPORT })
  const problems = []
  page.on('pageerror', (error) => problems.push(`page error: ${error.message}`))
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(`console error: ${message.text().trim()}`)
  })
  // Web fonts are decoration; a network hiccup must not fail the run.
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (route) =>
    route.fulfill({ status: 200, contentType: 'text/css', body: '' }))

  try {
    await page.goto(`${baseUrl}?dev=1`)
    // Everything, the rider model included, is loaded and has drawn a frame.
    await page.waitForLoadState('networkidle')
    await page.waitForFunction(() => window.__snowvr?.gameTime() > 0.2, null, { timeout: 30000 })
    await act(page)
    await page.addStyleTag({ content: '.overlay-panel{opacity:0!important}' })
    const png = await page.screenshot({ path: `${SHOT_DIR}/${name}.png` })
    await IMAGE_CHECKS[name]?.(page, png)
  } catch (error) {
    problems.push(error.message)
  }
  await page.close()
  return problems
}

await mkdir(SHOT_DIR, { recursive: true })
const server = await preview({
  build: { outDir: process.env.SNOWVR_DIST ?? 'dist' },
  preview: { port: 0, host: '127.0.0.1' },
  logLevel: 'error',
})
let browser
try {
  browser = await chromium.launch({ channel: 'chromium', args: GPU_ARGS })
  const { port } = server.httpServer.address()
  const baseUrl = `http://127.0.0.1:${port}/SnowVR/`
  // ONLY=runGully,wall plays just those, for a closer look while working.
  const only = process.env.ONLY?.split(',')
  // SHARD=2/4 plays every fourth scenario from the second, so machines can share the work.
  const [shard, shards] = (process.env.SHARD ?? '1/1').split('/').map(Number)
  assert(shard >= 1 && shard <= shards, `SHARD should look like 2/4, not ${process.env.SHARD}`)
  const queue = Object.entries(SCENARIOS)
    .filter(([name]) => !only || only.includes(name))
    .filter((_, i) => i % shards === shard - 1)
  assert(queue.length > 0, 'no scenarios to play')
  const results = []
  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [name, act] = next
      const started = Date.now()
      const problems = await runScenario(browser, baseUrl, name, act)
      results.push([name, problems, Math.round((Date.now() - started) / 1000)])
    }
  }
  await Promise.all(Array.from({ length: PARALLEL_PAGES }, worker))
  for (const [name, problems, seconds] of results) {
    console.log(`${problems.length === 0 ? 'PASS' : 'FAIL'} ${name} (${seconds} s)`)
    for (const problem of problems) console.log(`  ${problem}`)
    if (problems.length > 0) process.exitCode = 1
  }
} finally {
  await browser?.close()
  await new Promise((resolve) => server.httpServer.close(resolve))
}
