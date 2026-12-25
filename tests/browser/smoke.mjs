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
import { chromium } from 'playwright'
import { preview } from 'vite'

const SHOT_DIR = '.review-tmp/stage1'
const GPU_ARGS = process.env.SNOWVR_GPU === '1'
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
        values.push(0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2])
      }
    }
    values.sort((a, b) => a - b)
    const at = (fraction) => Math.round(values[Math.floor((values.length - 1) * fraction)])
    return { p5: at(0.05), p95: at(0.95) }
  }, png.toString('base64'))
}

/** Checks run against the finished screenshot, after the overlays are hidden. */
const IMAGE_CHECKS = {
  async ride(page, png) {
    const { p5, p95 } = await snowLuminance(page, png)
    console.log(`  ride snow luminance: p5 ${p5}, p95 ${p95}`)
    assert(p95 <= 245, `sunlit snow is blown out: p95 luminance ${p95}`)
    assert(p95 - p5 >= 50, `snow is too flat to read: spread ${p95 - p5}`)
  },
}

/**
 * Holds keys the way a keyboard does, auto-repeat included. A single early
 * keydown is lost while the rider model is still loading.
 */
async function hold(page, keys, milliseconds) {
  const end = Date.now() + milliseconds
  while (Date.now() < end) {
    for (const key of keys) await page.keyboard.down(key)
    await page.waitForTimeout(100)
  }
}

const SCENARIOS = {
  async start(page) {
    await page.waitForTimeout(3000)
  },
  async ride(page) {
    await page.waitForTimeout(1000)
    await hold(page, ['w'], 2000)
  },
  async mountain(page) {
    await page.waitForTimeout(1000)
    await page.keyboard.press('4')
    await page.mouse.move(420, 300)
    await hold(page, ['w'], 700)
    await page.keyboard.up('w')
    await hold(page, ['e'], 700)
    await page.keyboard.up('e')
    await page.waitForTimeout(1500)
  },
  async cast(page) {
    await page.keyboard.down('e')
    await page.waitForTimeout(1000)
    assert(await casting(page) === 'true', `holding E should cast, data-casting=${await casting(page)}`)
    await page.evaluate(() => window.dispatchEvent(new Event('blur')))
    await page.waitForTimeout(300)
    assert(await casting(page) === 'false', 'losing focus should stop casting')
  },
}

async function runScenario(browser, baseUrl, name, act) {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } })
  const problems = []
  page.on('pageerror', (error) => problems.push(`page error: ${error.message}`))
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(`console error: ${message.text().trim()}`)
  })
  // Web fonts are decoration; a network hiccup must not fail the run.
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (route) =>
    route.fulfill({ status: 200, contentType: 'text/css', body: '' }))

  try {
    await page.goto(baseUrl)
    await page.waitForSelector('canvas', { timeout: 15000 })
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
  const results = await Promise.all(
    Object.entries(SCENARIOS).map(async ([name, act]) =>
      [name, await runScenario(browser, baseUrl, name, act)]),
  )
  for (const [name, problems] of results) {
    console.log(`${problems.length === 0 ? 'PASS' : 'FAIL'} ${name}`)
    for (const problem of problems) console.log(`  ${problem}`)
    if (problems.length > 0) process.exitCode = 1
  }
} finally {
  await browser?.close()
  await new Promise((resolve) => server.httpServer.close(resolve))
}
