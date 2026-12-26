/**
 * Rides through every part of the run on the hardware GPU and prints what each
 * costs: script time per frame, draw calls and triangles. About a minute.
 *
 *   npm run build && node tests/browser/perf.mjs
 *   LEVEL=canyon node tests/browser/perf.mjs
 */
import { chromium } from 'playwright'
import { preview } from 'vite'

const PLACES = { bowl: 10, powder: 80, wall: 125, canyon: 200, chasm: 296, glacier: 346, village: 425 }

const server = await preview({ preview: { port: 0, host: '127.0.0.1' }, logLevel: 'error' })
const browser = await chromium.launch({
  channel: 'chromium',
  args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--enable-gpu', '--ignore-gpu-blocklist'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  await page.addInitScript(() => {
    const frames = []
    window.__frames = frames
    let current = null
    let stamp = -1
    const request = window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame = (callback) => request((time) => {
      if (time !== stamp) {
        stamp = time
        current = { script: 0, calls: 0, triangles: 0 }
        frames.push(current)
      }
      const start = performance.now()
      callback(time)
      current.script += performance.now() - start
    })
    const proto = WebGL2RenderingContext.prototype
    const count = (name, vertices, copies) => {
      const original = proto[name]
      proto[name] = function (...args) {
        if (current) {
          current.calls += 1
          if (args[0] === this.TRIANGLES) current.triangles += (args[vertices] / 3) * (copies ? args[copies] : 1)
        }
        return original.apply(this, args)
      }
    }
    count('drawArrays', 2)
    count('drawElements', 1)
    count('drawArraysInstanced', 2, 3)
    count('drawElementsInstanced', 1, 4)
  })
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/SnowVR/?dev=1&level=${process.env.LEVEL ?? 'mountain'}`)
  await page.waitForLoadState('networkidle')
  await page.waitForFunction(() => window.__snowvr?.gameTime?.() > 1)
  await page.keyboard.down('w')
  console.log('place     frames  script ms: median   p95   max   draws  triangles')
  for (const [place, z] of Object.entries(PLACES)) {
    await page.evaluate((to) => window.__snowvr.teleport(window.__snowvr.lineAt(to), to), z)
    await page.waitForTimeout(800)
    // Riding, with a cast in the middle of it.
    await page.evaluate(() => { window.__frames.length = 0 })
    await page.waitForTimeout(1500)
    await page.keyboard.press('e')
    await page.waitForTimeout(2500)
    const result = await page.evaluate(() => {
      const frames = window.__frames.slice(1, -1)
      const script = frames.map((frame) => frame.script).sort((a, b) => a - b)
      const at = (share) => script[Math.floor((script.length - 1) * share)].toFixed(1)
      const most = (key) => Math.round(Math.max(...frames.map((frame) => frame[key])))
      return [frames.length, at(0.5), at(0.95), at(1), most('calls'), most('triangles')]
    })
    const [count, median, p95, max, calls, triangles] = result
    console.log(`${place.padEnd(10)}${String(count).padStart(5)}${median.padStart(19)}${p95.padStart(6)}${max.padStart(6)}${String(calls).padStart(8)}${String(triangles).padStart(11)}`)
  }
} finally {
  await browser.close()
  await new Promise((resolve) => server.httpServer.close(resolve))
}
