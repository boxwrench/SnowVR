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
// Software rendering is CPU-bound, so small CI machines run fewer pages at once.
const PARALLEL_PAGES = USE_GPU ? 8 : Math.max(1, Math.floor(availableParallelism() / 3))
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

/** Waits for simulated time, so a slow software renderer plays the same scene. */
async function play(page, seconds) {
  const end = await page.evaluate((s) => window.__snowvr.gameTime() + s, seconds)
  await page.waitForFunction((t) => window.__snowvr.gameTime() >= t, end, { timeout: 40000 })
}

async function hold(page, key, seconds) {
  await page.keyboard.down(key)
  await play(page, seconds)
}

/** Software rendering simulates slowly; drift per step is the same either way. */
const SETTLE_SECONDS = USE_GPU ? 30 : 5

/** Compares drawn and ridden snow along two lines through a freshly cast shape. */
async function assertShapesAgree(page, spellKey) {
  await page.keyboard.press(spellKey)
  await page.mouse.move(VIEWPORT.width * 0.44, VIEWPORT.height * 0.55)
  await hold(page, 'e', 0.8)
  const target = await page.evaluate(() => window.__snowvr.brushPosition())
  await page.keyboard.up('e')
  const gaps = await page.evaluate(([[x, z], seconds]) => {
    window.__snowvr.settle(seconds)
    const samples = []
    for (let offset = -5; offset <= 5; offset += 0.5) {
      samples.push(window.__snowvr.sampleSnow(x + offset, z), window.__snowvr.sampleSnow(x, z + offset))
    }
    const difference = samples.map(({ gpu, cpu }) => Math.abs(gpu - cpu))
    return {
      worst: Math.max(...difference),
      mean: difference.reduce((sum, value) => sum + value, 0) / difference.length,
      tallest: Math.max(...samples.map(({ cpu }) => cpu)),
    }
  }, [target, SETTLE_SECONDS])
  console.log(`  spell ${spellKey} after ${SETTLE_SECONDS} s: worst gap ${gaps.worst.toFixed(2)} m, mean ${gaps.mean.toFixed(2)} m, tallest ${gaps.tallest.toFixed(2)} m`)
  assert(gaps.tallest > 0.3, 'expected a raised shape to compare')
  assert(gaps.worst < 0.35 && gaps.mean < 0.1, 'seen and ridden snow disagree')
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
  async mountain(page) {
    await page.keyboard.press('4')
    await page.mouse.move(VIEWPORT.width * 0.44, VIEWPORT.height * 0.55)
    await hold(page, 'w', 0.7)
    await page.keyboard.up('w')
    await hold(page, 'e', 1)
    const target = await page.evaluate(() => window.__snowvr.brushPosition())
    await page.keyboard.up('e')
    await play(page, 2)
    const { gpu, cpu } = await page.evaluate(([x, z]) => window.__snowvr.sampleSnow(x, z), target)
    console.log(`  mountain height: seen ${gpu.toFixed(2)} m, ridden ${cpu.toFixed(2)} m`)
    assert(gpu > 0.5 && cpu > 0.5, 'the raised mountain should stand taller than 0.5 m')
    assert(Math.abs(gpu - cpu) < 0.25, 'seen and ridden snow disagree')
  },
  /** Glacier Trail is a route to follow, so it has to stand out from snow. */
  async ice(page) {
    await page.keyboard.press('2')
    await page.mouse.move(VIEWPORT.width * 0.5, VIEWPORT.height * 0.6)
    await hold(page, 'e', 1)
    const [x, z] = await page.evaluate(() => window.__snowvr.brushPosition())
    await page.keyboard.up('e')
    // Move the aim ring away and let the frost particles fade.
    await page.mouse.move(VIEWPORT.width * 0.1, VIEWPORT.height * 0.95)
    await play(page, 2.5)
    const spots = await page.evaluate(([x, z]) => [
      window.__snowvr.screenPosition(x - 0.9, z),
      window.__snowvr.screenPosition(x - 0.9, z + 5),
    ], [x, z])
    await page.addStyleTag({ content: '.overlay-panel{opacity:0!important}' })
    const png = await page.screenshot()
    const [ice, snow] = [await patchColor(page, png, spots[0]), await patchColor(page, png, spots[1])]
    const distance = Math.hypot(...ice.map((value, c) => value - snow[c]))
    console.log(`  ice rgb ${ice}, snow rgb ${snow}, difference ${distance.toFixed(0)}`)
    assert(distance >= 90, 'glacier ice is hard to tell from snow')
  },
  /** Shapes must still agree long after the cast, not only at first. */
  async mountainLater(page) {
    await assertShapesAgree(page, '4')
  },
  async channelLater(page) {
    await assertShapesAgree(page, '1')
  },
  /** The Quest browser drops the WebGL context when the headset sleeps. */
  async recover(page) {
    await page.keyboard.press('4')
    await hold(page, 'e', 0.7)
    const target = await page.evaluate(() => window.__snowvr.brushPosition())
    await page.keyboard.up('e')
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
    await page.keyboard.press('4')
    await page.mouse.move(VIEWPORT.width * 0.44, VIEWPORT.height * 0.55)
    await hold(page, 'e', 0.8)
    const target = await page.evaluate(() => window.__snowvr.brushPosition())
    await page.keyboard.up('e')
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
  /** Riding into the chasm: airborne, then back at the near edge. */
  async chasm(page) {
    await page.evaluate(() => window.__snowvr.teleport(0, 306))
    await page.keyboard.down('w')
    await page.waitForFunction(() => !window.__snowvr.rider().grounded, null, { timeout: 30000 })
    await page.keyboard.up('w')
    await play(page, 3.2)
    const { position, grounded } = await page.evaluate(() => window.__snowvr.rider())
    console.log(`  after the chasm: z ${position[2].toFixed(1)}, grounded ${grounded}`)
    assert(grounded && position[2] > 300 && position[2] < 320, 'the rider should be back at the near edge')
  },
  async cast(page) {
    await hold(page, 'e', 1)
    assert(await casting(page) === 'true', `holding E should cast, data-casting=${await casting(page)}`)
    await page.evaluate(() => window.dispatchEvent(new Event('blur')))
    await play(page, 0.2)
    assert(await casting(page) === 'false', 'losing focus should stop casting')
  },
}

/** Fixed viewpoints along the run, to be opened and looked at. */
// They are for the eye, so the slow software renderer skips them.
for (const z of !USE_GPU ? [] : [100, 140, 172, 235, 306, 372, 430]) {
  SCENARIOS[`view${z}`] = async (page) => {
    await page.evaluate((to) => window.__snowvr.teleport(0, to), z)
    await play(page, 0.6)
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
const server = await preview({ preview: { port: 0, host: '127.0.0.1' }, logLevel: 'error' })
let browser
try {
  browser = await chromium.launch({ channel: 'chromium', args: GPU_ARGS })
  const { port } = server.httpServer.address()
  const baseUrl = `http://127.0.0.1:${port}/SnowVR/`
  const queue = Object.entries(SCENARIOS)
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
