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

const SCENARIOS = {
  async start(page) {
    await page.waitForTimeout(3000)
  },
  async ride(page) {
    await page.keyboard.down('w')
    await page.waitForTimeout(3000)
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
    await page.screenshot({ path: `${SHOT_DIR}/${name}.png` })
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
