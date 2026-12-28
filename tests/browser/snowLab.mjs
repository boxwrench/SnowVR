/**
 * Rides the same stretch with today's snow and with each snow lab idea, alone and
 * together, and prints what each costs the graphics chip. Also takes a picture of
 * both sides. About a minute.
 *
 *   npm run build && node tests/browser/snowLab.mjs
 *   MIXES=powder,all PICTURES=1 node tests/browser/snowLab.mjs
 */
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'
import { preview } from 'vite'

const MIXES = (process.env.MIXES ?? 'powder,glints,drift,glow,all').split(',')
const PICTURES = process.env.PICTURES === '1'
const OUT = '.review-tmp/snowlab'
// Both eyes of a Quest 3 at its usual size are about 5.9 million pixels.
const SIZE = PICTURES ? { width: 1280, height: 720 } : { width: 3360, height: 1760 }

await mkdir(OUT, { recursive: true })
const server = await preview({ preview: { port: 0, host: '127.0.0.1' }, logLevel: 'error' })
const browser = await chromium.launch({
  channel: 'chromium',
  args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--enable-gpu', '--ignore-gpu-blocklist',
    // Flat out, or the chip slows its clock to save power and the times mean nothing.
    ...(PICTURES ? [] : ['--disable-gpu-vsync', '--disable-frame-rate-limit'])],
})

/** From standing, hard turns either way over fresh snow and past a raised ridge. */
async function ride(page, z) {
  await page.evaluate((z) => {
    window.__snowvr.teleport(window.__snowvr.lineAt(z), z)
    window.__snowvr.cast('raise', window.__snowvr.lineAt(z) + 5, z + 12, 0.4, 1)
    window.__snowvr.cast('carve', window.__snowvr.lineAt(z) - 4, z + 8, 0, 1)
  }, z)
  await page.keyboard.down('w')
  await page.waitForTimeout(1100)
  for (const [key, time] of [['a', 700], ['d', 1000]]) {
    await page.keyboard.down(key)
    await page.waitForTimeout(time)
    if (key === 'd') return
    await page.keyboard.up(key)
  }
}
async function stop(page) {
  await page.keyboard.up('d')
  await page.keyboard.up('w')
}

async function open(mix) {
  const page = await browser.newPage({ viewport: SIZE })
  page.on('pageerror', (error) => { console.log(`  page error: ${error.message}`); process.exitCode = 1 })
  page.on('console', (message) => { if (message.type() === 'error') { console.log(`  ${message.text()}`); process.exitCode = 1 } })
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/SnowVR/?dev=1&test&level=mountain&snow=${mix}`)
  await page.waitForLoadState('networkidle')
  await page.waitForFunction(() => window.__snowvr?.gameTime?.() > 1)
  return page
}

try {
  if (PICTURES) {
    await Promise.all(MIXES.map(async (mix) => {
      const page = await open(mix)
      await page.addStyleTag({ content: '.overlay-panel{opacity:0!important}' })
      for (const side of ['new', 'old']) {
        await ride(page, 20)
        await page.screenshot({ path: `${OUT}/${mix}-ride-${side}.png` })
        await stop(page)
        await page.keyboard.press('b')
      }
      // Standing by a ridge and a trench, where nothing moves between the two.
      await page.evaluate(() => {
        const x = window.__snowvr.lineAt(20)
        window.__snowvr.teleport(x, 20)
        window.__snowvr.cast('carve', x - 2, 22, 0.15, 1)
        window.__snowvr.cast('raise', x + 3, 24, 0.7, 0.6)
      })
      await page.waitForTimeout(3000)
      for (const side of ['new', 'old']) {
        await page.screenshot({ path: `${OUT}/${mix}-still-${side}.png` })
        await page.keyboard.press('b')
        await page.waitForTimeout(150)
      }
      await page.close()
    }))
  } else {
    console.log('mix       today ms   new ms   added')
    // One at a time: pages drawing together would slow each other.
    for (const mix of MIXES) {
      const page = await open(mix)
      for (let i = 0; i < 4; i += 1) {
        await ride(page, 20)
        await stop(page)
        // New, old, old, new: whatever drifts over time falls on both sides alike.
        if (i % 2 === 0) await page.keyboard.press('b')
      }
      const { before, after } = await page.evaluate(() => window.__snowvr.snowLab().cost)
      const [old, now] = [before.gpu, after.gpu]
      console.log(`${mix.padEnd(8)}${old.toFixed(2).padStart(10)}${now.toFixed(2).padStart(9)}${`${Math.round((now / old - 1) * 100)}%`.padStart(8)}`)
      await page.close()
    }
  }
} finally {
  await browser.close()
  await new Promise((resolve) => server.httpServer.close(resolve))
}
