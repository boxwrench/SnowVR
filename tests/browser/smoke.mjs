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
import { readdirSync } from 'node:fs'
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
/** Every sound the game ships, so that a new one is waited for too. */
const SOUND_FILES = readdirSync(new URL('../../public/audio', import.meta.url)).filter((file) => file.endsWith('.mp3')).length

/** Waits for simulated time, so a slow software renderer plays the same scene. */
async function play(page, seconds) {
  await loaded(page)
  const end = await page.evaluate((s) => window.__snowvr.gameTime() + s, seconds)
  await page.waitForFunction((t) => window.__snowvr.gameTime?.() >= t, end, { timeout: SLOWEST })
}

/** Everything, the rider model included, is there and has drawn a frame. The clock is gone while a model loads. */
async function loaded(page) {
  await page.waitForLoadState('networkidle')
  await page.waitForFunction(() => window.__snowvr?.gameTime?.() > 0.2, null, { timeout: SLOWEST })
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

/** Scenarios that do not start straight on the big mountain. */
const QUERIES = { playtest: '&test', snowLab: '&test', snowLabPanel: '&test&panel=1', snowLabVr: '&test&level=bowl&snow=all', spots: '&test&panel=1', menu: '', title: '', panel: '&panel=1', comfortPanel: '&panel=1', comfort: '&level=bowl', steady: '&level=bowl', vr: '', levels: '', characters: '', fox: '', hare: '', bear: '', seal: '', owl: '', controls: '', bowl: '&level=bowl', woods: '&level=woods', canyon: '&level=canyon', rollers: '&level=canyon', glacier: '&level=glacier', monster: '&level=monster', caught: '&level=monster', finish: '&level=bowl' }
for (const z of [40, 100, 160, 300, 380]) QUERIES[`bowl${z}`] = '&level=bowl'
for (const z of [30, 85, 140, 240, 312, 375]) QUERIES[`woods${z}`] = '&level=woods'

for (const z of [58, 72, 106, 150, 190, 205, 222, 250, 280, 300, 345]) QUERIES[`canyon${z}`] = '&level=canyon'
for (const z of [8, 60, 100, 135, 185, 240, 285, 350, 385]) QUERIES[`glacier${z}`] = '&level=glacier'

for (const z of [30, 74, 190, 240, 356, 440]) QUERIES[`monster${z}`] = '&level=monster'

const level = (page) => page.evaluate(() => window.__snowvr.level())
const playing = (page, id) => page.waitForFunction((id) => {
  const now = window.__snowvr?.level?.()
  return now?.playing && now.level === id
}, id, { timeout: SLOWEST })

const earned = (page) => page.addInitScript(() => {
  if (!localStorage.getItem('snowvr-progress')) {
    localStorage.setItem('snowvr-progress', '{"finished":["bowl"],"stars":{"bowl":["penguins","trick","tape"],"mountain":["penguins","trick","tape"]}}')
  }
})

/** Enough stars for everybody there is. */
const earnedAll = (page) => page.addInitScript(() => {
  if (!localStorage.getItem('snowvr-progress')) {
    const all = ['penguins', 'trick', 'tape']
    localStorage.setItem('snowvr-progress', JSON.stringify({ finished: ['bowl'], stars: { bowl: all, woods: all, canyon: all, mountain: all } }))
  }
})

/** An emulated Quest 3 in place of the browser's own VR support, which has no headset. */
async function headset(page) {
  await page.addInitScript(() => {
    for (const name of Object.getOwnPropertyNames(window)) if (/^XR/.test(name)) delete window[name]
    delete Navigator.prototype.xr
  })
  await page.addInitScript({ path: 'node_modules/iwer/build/iwer.min.js' })
  await page.addInitScript(() => {
    window.__headset = new window.IWER.XRDevice(window.IWER.metaQuest3)
    window.__headset.ipd = 0
    window.__headset.installRuntime()
  })
}

/** Chooses how the view turns, enters the headset, turns the rider right round, and reports what the view did. */
async function turnAbout(page, name) {
  await playing(page, 'bowl')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'VR comfort' }).click()
  await page.getByRole('button', { name }).click()
  await page.waitForSelector(`.menu-choices [aria-pressed=true]:has-text("${name}")`)
  await page.screenshot({ path: `${SHOT_DIR}/${name.toLowerCase()}Chosen.png` })
  assert(await page.evaluate(() => localStorage.getItem('snowvr-comfort')) === name.toLowerCase(), 'the choice should be remembered')
  await page.getByRole('button', { name: 'Back' }).click()
  await page.getByRole('button', { name: 'Enter VR' }).click()
  await page.waitForFunction(() => window.__headset.activeSession && !document.querySelector('main.menu'), null, { timeout: SLOWEST })
  await page.keyboard.press('Escape')
  await playing(page, 'bowl')
  await page.evaluate(() => {
    window.__views = [window.__snowvr.view()]
    // Once in every frame of the headset: a timer can miss the white one on a busy machine.
    const session = window.__headset.activeSession
    window.__watching = true
    const look = () => {
      if (!window.__watching) return
      window.__views.push(window.__snowvr.view())
      session.requestAnimationFrame(look)
    }
    session.requestAnimationFrame(look)
  })
  await page.keyboard.down('d')
  await page.waitForFunction(() => Math.abs(window.__snowvr.rider().heading) > 2.6, null, { timeout: SLOWEST })
  await page.keyboard.up('d')
  await play(page, 1.5)
  return page.evaluate(() => {
    window.__watching = false
    const views = window.__views
    if (views.length < 20) throw new Error(`only ${views.length} views were seen`)
    const steps = views.slice(1).map(({ yaw, veil }, i) => ({ step: Math.abs(yaw - views[i].yaw), veil }))
    return { jumps: steps.filter(({ step }) => step > 0.3), whitest: Math.max(...views.map(({ veil }) => veil)), end: views.at(-1), heading: window.__snowvr.rider().heading }
  })
}

/** Before the page loads. */
const SETUPS = {
  /** Enough stars for everybody who has been made. */
  fox: earned,
  hare: earned,
  bear: earned,
  seal: earnedAll,
  owl: earnedAll,
  vr: headset,
  snowLabVr: headset,
  comfort: headset,
  steady: headset,
}

/** Chosen from the page, remembered, and ridden. */
async function rideAs(page, id, name) {
  await page.getByRole('button', { name: 'Characters' }).click()
  await page.getByRole('button', { name }).click()
  await page.waitForSelector(`.menu-card[aria-pressed=true]:has-text("${name}")`)
  await play(page, 0.2)
  await page.screenshot({ path: `${SHOT_DIR}/${id}Card.png` })
  const saved = await page.evaluate(() => localStorage.getItem('snowvr-progress'))
  assert(JSON.parse(saved).rider === id, `the choice should be saved: ${saved}`)
  await page.getByRole('button', { name: 'Back' }).click()
  await page.getByRole('button', { name: 'Play' }).click()
  await playing(page, 'woods')
  await page.waitForLoadState('networkidle')
  await play(page, 0.5)
  await page.screenshot({ path: `${SHOT_DIR}/${id}Start.png` })
  await hold(page, 'w', 1)
  await hold(page, 'd', 0.5)
  await page.keyboard.up('d')
  await page.keyboard.press('j')
  await play(page, 0.3)
}

const SCENARIOS = {
  /** In a headset: point at Play, pull the trigger, jump with A, and open and close the menu. */
  async vr(page) {
    const press = async (hand, button) => {
      for (const value of [1, 0]) {
        await page.evaluate(([hand, button, value]) =>
          window.__headset.controllers[hand].updateButtonValue(button, value), [hand, button, value])
        await play(page, 0.15)
      }
    }
    await page.getByRole('button', { name: 'Enter VR' }).click()
    await page.waitForFunction(() => window.__headset.activeSession && !document.querySelector('main.menu'), null, { timeout: SLOWEST })
    // From the right hand to the middle of the Play button, at the panel's lower left.
    await page.evaluate(() => {
      const hand = window.__headset.controllers.right
      hand.position.set(0.2, 1.3, -0.2)
      const [x, y, z] = [-1.26 - 0.2, 0.59 - 1.3, -2.9 + 0.2]
      const yaw = Math.atan2(-x, -z) / 2
      const pitch = Math.atan2(y, Math.hypot(x, z)) / 2
      hand.quaternion.set(
        Math.cos(yaw) * Math.sin(pitch), Math.sin(yaw) * Math.cos(pitch),
        -Math.sin(yaw) * Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch),
      )
    })
    await play(page, 0.5)
    // A slow squeeze: the level starts on the pull, not on letting go.
    const trigger = (value) => page.evaluate((to) => window.__headset.controllers.right.updateButtonValue('trigger', to), value)
    await trigger(1)
    await playing(page, 'bowl')
    await play(page, 0.3)
    assert(await casting(page) !== 'true', 'the pull that chose a level should not also cast')
    await trigger(0)
    assert(await page.evaluate(() => Boolean(window.__headset.activeSession)), 'changing level should not leave VR')
    await play(page, 0.5)
    assert((await page.evaluate(() => window.__snowvr.rider())).grounded, 'the ride should start on the snow')
    // Watched from before the press: on a busy machine the jump is over by the time it is let go.
    const jumped = page.waitForFunction(() => !window.__snowvr.rider().grounded, null, { timeout: 30000 }).then(() => true, () => false)
    await press('right', 'a-button')
    assert(await jumped, 'A should jump')
    await press('left', 'x-button')
    assert(!(await level(page)).playing, 'X should open the menu')
    await press('left', 'y-button')
    assert((await level(page)).playing, 'Y should close it again')
  },
  /** Blink: the view jumps once, only while white, and ends up behind the rider. */
  async comfort(page) {
    const { jumps, end, heading } = await turnAbout(page, 'Blink')
    assert(jumps.length === 1 && jumps[0].veil === 1, `one jump, hidden in white: ${JSON.stringify(jumps)}`)
    assert(end.veil === 0 && Math.abs(Math.sin((end.yaw - heading) / 2)) < 0.15, `the view should be clear, and behind the rider: ${JSON.stringify({ end, heading })}`)
  },
  /** Steady: the view never turns. */
  async steady(page) {
    const { jumps, whitest, end } = await turnAbout(page, 'Steady')
    assert(jumps.length === 0 && whitest === 0 && end.yaw === 0, `the view should not turn: ${JSON.stringify({ jumps, whitest, end })}`)
  },
  /** From the title into the first level with the keyboard alone, and out to the menu and back. */
  async menu(page) {
    assert(!(await level(page)).playing, 'the game should open on its title')
    await page.keyboard.press('Enter')
    await playing(page, 'bowl')
    await play(page, 0.5)
    const height = await page.evaluate(() => {
      const [x, y, z] = window.__snowvr.rider().position
      return { x, y, z, ...window.__snowvr.sampleSnow(x, z) }
    })
    assert(Math.abs(height.z) < 3 && Math.abs(height.gpu - height.cpu) < 0.1, `should stand at the top: ${JSON.stringify(height)}`)
    // Only Raise is known here.
    assert(await page.locator('.spell-btn.unknown').count() === 3, 'three powers are still to be learned')
    await page.keyboard.press('Escape')
    await page.waitForSelector('.menu-title')
    await page.keyboard.down('w')
    await play(page, 0.5)
    await page.keyboard.up('w')
    assert((await page.evaluate(() => window.__snowvr.rider())).speed < 0.5, 'nobody rides behind the menu')
    await page.keyboard.press('Escape')
    await playing(page, 'bowl')
  },
  /** `?test`: anywhere, as anybody, with nothing saved. */
  async playtest(page) {
    const go = async (level, spot) => {
      await page.getByRole('button', { name: level }).click()
      await page.getByRole('button', { name: spot }).click()
    }
    const z = () => page.evaluate(() => window.__snowvr.rider().position[2])
    await page.getByRole('button', { name: 'Characters' }).click()
    assert(await page.locator('.menu-card.shadow').count() === 0, 'everybody can be chosen')
    await page.getByRole('button', { name: 'Chad' }).click()
    await page.getByRole('button', { name: 'Back' }).click()
    await page.getByRole('button', { name: 'Levels' }).click()
    assert(await page.locator('button.menu-card:disabled').count() === 0, 'every level is open')
    await go('Glacier Gulch', 'Blue canyon river')
    await playing(page, 'glacier')
    await play(page, 0.3)
    assert(Math.abs(await z() - 214) < 3, `should stand by the river, not at ${await z()}`)
    assert(await page.locator('.spell-btn.active').innerText().then((words) => words.includes('Carve')), 'Carve should be ready')
    await page.screenshot({ path: `${SHOT_DIR}/playtestRiver.png` })
    await page.keyboard.press('Escape')
    await page.waitForSelector('.menu-spots')
    await page.screenshot({ path: `${SHOT_DIR}/playtestSpots.png` })
    await page.getByRole('button', { name: 'Back' }).click()
    await go('The Snow Monster', 'First ambush')
    await playing(page, 'monster')
    await page.keyboard.down('w')
    await page.waitForFunction(() => window.__snowvr.chase().stage === 'ahead', null, { timeout: SLOWEST })
    await page.keyboard.up('w')
    // The same level again, from another place.
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'A new friend' }).click()
    await playing(page, 'monster')
    await play(page, 0.3)
    assert(Math.abs(await z() - 428) < 3, `should be near the village, not at ${await z()}`)
    assert(await page.evaluate(() => localStorage.getItem('snowvr-progress')) === null, 'playtesting should save nothing')
  },
  /** Better-snow ideas, switched on from the menu and flipped with the old snow while riding. */
  async snowLab(page) {
    const lab = () => page.evaluate(() => window.__snowvr.snowLab())
    await page.getByRole('button', { name: 'Levels' }).click()
    await page.getByRole('button', { name: 'Snow lab' }).click()
    await page.getByRole('button', { name: 'Billowing powder' }).click()
    await page.getByRole('button', { name: 'Rainbow glints' }).click()
    await page.waitForSelector('.menu-choices [aria-pressed=true]:has-text("Rainbow glints")')
    await page.screenshot({ path: `${SHOT_DIR}/snowLabPage.png` })
    await page.getByRole('button', { name: 'Levels' }).click()
    await page.getByRole('button', { name: 'Powder Bowl' }).click()
    await page.getByRole('button', { name: 'The start' }).click()
    await playing(page, 'bowl')
    await page.keyboard.down('w')
    await page.waitForFunction(() => window.__snowvr.snowLab().cost.after.reports > 0, null, { timeout: SLOWEST })
    await page.screenshot({ path: `${SHOT_DIR}/snowLabNew.png` })
    assert((await lab()).showing, 'the chosen snow should be in view')
    await page.keyboard.press('b')
    assert(!(await lab()).showing, 'B should bring back the old snow')
    await page.waitForFunction(() => window.__snowvr.snowLab().cost.before.reports > 0, null, { timeout: SLOWEST })
    await page.locator('.lab-badge').click()
    assert((await lab()).showing, 'a tap should show the new snow again')
    // Every effect at once must compile and draw too.
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Snow lab' }).click()
    await page.getByRole('button', { name: 'All four' }).click()
    await page.getByRole('button', { name: 'Keep riding' }).click()
    await playing(page, 'bowl')
    await play(page, 1)
    assert((await lab()).chosen.length === 4, 'all four should be on')
  },
  async snowLabPanel(page) {
    await page.getByRole('button', { name: 'Levels' }).click()
    await page.getByRole('button', { name: 'Snow lab' }).click()
    await page.getByRole('button', { name: 'Blowing snow' }).click()
    await page.addStyleTag({ content: 'main.menu{display:none!important}' })
    await play(page, 0.6)
  },
  /** In a headset, a click of the right stick flips the snow, once for each press. */
  async snowLabVr(page) {
    await playing(page, 'bowl')
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Back' }).click()
    await page.getByRole('button', { name: 'Back' }).click()
    await page.getByRole('button', { name: 'Enter VR' }).click()
    await page.waitForFunction(() => window.__headset.activeSession && !document.querySelector('main.menu'), null, { timeout: SLOWEST })
    await page.keyboard.press('Escape')
    await playing(page, 'bowl')
    await play(page, 0.5)
    for (const showing of [false, true]) {
      await page.evaluate(() => window.__headset.controllers.right.updateButtonValue('thumbstick', 1))
      await play(page, 0.4)
      assert(await page.evaluate(() => window.__snowvr.snowLab().showing) === showing, `a click should flip the snow to ${showing ? 'new' : 'old'}`)
      await page.evaluate(() => window.__headset.controllers.right.updateButtonValue('thumbstick', 0))
      await play(page, 0.2)
    }
  },
  /** The same list on the headset's panel. */
  async spots(page) {
    await page.getByRole('button', { name: 'Levels' }).click()
    await page.getByRole('button', { name: 'Boulder Canyon' }).click()
    await page.addStyleTag({ content: 'main.menu{display:none!important}' })
    await play(page, 0.6)
  },
  async title(page) {
    const link = page.getByRole('link', { name: 'GitHub' })
    assert(await link.getAttribute('href') === 'https://github.com/boxwrench/SnowVR', 'the title should link to the project')
    // The window without a graphics card is smaller than any phone, so use the sizes people have.
    const usual = page.viewportSize()
    for (const [width, height] of [[1280, 720], [390, 844], [844, 390]]) {
      await page.setViewportSize({ width, height })
      const box = await link.boundingBox()
      assert(box && box.height >= 44 && box.y + box.height <= height, `at ${width} x ${height} the link should be in sight and easy to tap: ${JSON.stringify(box)}`)
    }
    await page.setViewportSize(usual)
    await link.scrollIntoViewIfNeeded()
    const box = await link.boundingBox()
    assert(box && box.y >= 0 && box.y + box.height <= usual.height + 1, `the link should be a scroll away in a tiny window: ${JSON.stringify(box)}`)
    await play(page, 0.3)
  },
  async levels(page) {
    await page.getByRole('button', { name: 'Levels' }).click()
    assert(await page.locator('button.menu-card:disabled').count() === 4, 'four levels are locked at first')
    await play(page, 0.2)
  },
  async characters(page) {
    await page.getByRole('button', { name: 'Characters' }).click()
    assert(await page.locator('.menu-card.shadow').count() === 5, 'five characters are still in the shadows')
    await play(page, 0.2)
  },
  fox: (page) => rideAs(page, 'fox', 'Tiffany'),
  hare: (page) => rideAs(page, 'hare', 'Cody'),
  /** Faster on ice than anybody else. */
  async seal(page) {
    await rideAs(page, 'seal', 'Chad')
    // Ice from the board on, held for a while: faster than anybody else can go on it alone.
    await page.evaluate(() => window.__snowvr.teleport(0, 10))
    await page.keyboard.press('4')
    await page.keyboard.down('w')
    await page.keyboard.down('e')
    await page.waitForFunction(() => window.__snowvr.rider().speed > 38.5, null, { timeout: SLOWEST })
    await page.screenshot({ path: `${SHOT_DIR}/sealIce.png` })
    await page.keyboard.up('e')
    await page.keyboard.up('w')
  },
  /** An arrow shows the way to the tape until it is found. */
  async owl(page) {
    await rideAs(page, 'owl', 'Kevin')
    const { x, z } = { x: 38, z: 196 }
    const tapeX = await page.evaluate(([x, z]) => window.__snowvr.lineAt(z) + x, [x, z])
    const wrong = async () => {
      const [{ yaw, size }, { position }] = await page.evaluate(() => [window.__snowvr.pointer(), window.__snowvr.rider()])
      assert(size > 0.9, `the arrow should show, not at ${size}`)
      const off = Math.atan2(tapeX - position[0], z - position[2]) - yaw
      return Math.abs(Math.atan2(Math.sin(off), Math.cos(off)))
    }
    for (const at of [182, 215]) {
      await page.evaluate((at) => window.__snowvr.teleport(window.__snowvr.lineAt(at), at), at)
      await play(page, 1.2)
      const off = await wrong()
      assert(off < 0.1, `from ${at} the arrow is off by ${off}`)
      await page.screenshot({ path: `${SHOT_DIR}/owlArrow${at}.png` })
    }
    await page.evaluate(([x, z]) => window.__snowvr.teleport(x, z), [tapeX, z])
    await play(page, 1.2)
    const { size } = await page.evaluate(() => window.__snowvr.pointer())
    assert(size < 0.05, `the arrow should go once the tape is found, not stay at ${size}`)
  },
  /** His Push takes the whole ramp away; anybody else's leaves its sides standing. */
  async bear(page) {
    await rideAs(page, 'bear', 'Travis')
    const url = page.url()
    const sides = async () => {
      await page.goto(`${url}&level=mountain`)
      await playing(page, 'mountain')
      await play(page, 0.3)
      await page.keyboard.press('1')
      await hold(page, 'e', 0.5)
      await page.keyboard.up('e')
      const ramp = (await snowAhead(page)).highest
      assert(ramp > 2, `there should be a ramp to clear, tallest ${ramp}`)
      await play(page, 0.2)
      await page.keyboard.press('2')
      await hold(page, 'e', 0.5)
      await page.keyboard.up('e')
      await play(page, 0.3)
      return (await snowAhead(page)).highest
    }
    const strong = await sides()
    await page.screenshot({ path: `${SHOT_DIR}/bearPush.png` })
    await page.evaluate(() => {
      const saved = JSON.parse(localStorage.getItem('snowvr-progress'))
      localStorage.setItem('snowvr-progress', JSON.stringify({ ...saved, rider: 'penguin' }))
    })
    const usual = await sides()
    assert(strong < 0.5 && usual > 1, `Push should clear more for the bear: ${strong} m left, not ${usual}`)
  },
  async controls(page) {
    await page.getByRole('button', { name: 'Controls' }).click()
    await play(page, 0.2)
  },
  /** The headset's comfort page, reached from the corner of its title. */
  async comfortPanel(page) {
    await page.addStyleTag({ content: 'main.menu{display:none!important}' })
    await play(page, 0.5)
    await page.screenshot({ path: `${SHOT_DIR}/comfortTitle.png` })
    const { width, height } = page.viewportSize()
    // The panel's middle is the frame's middle; fractions of its size from there.
    const point = async (u, v) => {
      const tall = 2 * 2.9 * Math.tan((25 * Math.PI) / 180)
      const at = [width / 2 + (u - 0.5) * (3.4 / tall) * height, height / 2 + (v - 0.5) * (2.125 / tall) * height]
      await page.mouse.move(...at)
      await play(page, 0.2)
      await page.mouse.down()
      await page.mouse.up()
      await play(page, 0.3)
    }
    await point(0.12, 0.083)
    await point(0.5, 0.5)
    assert(await page.evaluate(() => localStorage.getItem('snowvr-comfort')) === 'blink', 'pointing at Blink should choose it')
  },
  /** The headset's floating panel, pointed at with the mouse. */
  async panel(page) {
    await page.addStyleTag({ content: 'main.menu{display:none!important}' })
    await play(page, 1)
    await page.screenshot({ path: `${SHOT_DIR}/panelTitle.png` })
    // Works outward from the middle of the picture until the panel's own button answers.
    for (const x of [0.28, 0.33, 0.38, 0.43]) {
      if ((await level(page)).playing) break
      await page.mouse.move(VIEWPORT.width * x, VIEWPORT.height * 0.85)
      await play(page, 0.2)
      await page.mouse.click(VIEWPORT.width * x, VIEWPORT.height * 0.85)
      await page.waitForTimeout(1500)
    }
    await playing(page, 'bowl')
  },
  async bowl(page) {
    await playing(page, 'bowl')
    await play(page, 1)
  },
  /** The first wall is as wide as the canyon, and one Push opens it. */
  async canyon(page) {
    await playing(page, 'canyon')
    await page.evaluate(() => window.__snowvr.teleport(0, 64))
    await play(page, 0.4)
    const before = await snowAhead(page)
    await page.screenshot({ path: `${SHOT_DIR}/canyonWall.png` })
    await page.keyboard.press('2')
    await hold(page, 'e', 0.5)
    await page.keyboard.up('e')
    await play(page, 0.4)
    const after = await snowAhead(page)
    assert(before.lowest > -1 && after.lowest < -4, `Push should open the wall: ${before.lowest} m, then ${after.lowest}`)
  },
  /** Great boulders come down the winding gorge, and a Push sends one flying. */
  async rollers(page) {
    await playing(page, 'canyon')
    await page.keyboard.press('2')
    await page.evaluate(() => window.__snowvr.teleport(window.__snowvr.lineAt(205), 205))
    await page.waitForFunction(() => window.__snowvr.rollers().places[0].stage === 'rolling', null, { timeout: SLOWEST })
    await page.screenshot({ path: `${SHOT_DIR}/rollersComing.png` })
    await page.keyboard.press('e', { delay: 60 })
    await page.waitForFunction(() => window.__snowvr.rollers().smashed > 0, null, { timeout: SLOWEST })
    await play(page, 0.25)
    const callout = await page.evaluate(() => window.__snowvr.callout())
    assert(callout === 'BOOYAH!', `blasting a boulder should be called out, not ${callout}`)
  },
  /** On the river of ice a board barely bites, until Carve cuts it a groove. */
  async glacier(page) {
    await playing(page, 'glacier')
    await page.keyboard.press('3')
    const run = async (carve) => {
      const seconds = await page.evaluate((carve) => new Promise((resolve) => {
        const game = window.__snowvr
        game.teleport(game.lineAt(76), 76)
        const started = game.gameTime()
        const down = {}
        const key = (key, code, on) => {
          if (Boolean(down[key]) === on) return
          down[key] = on
          window.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { key, code }))
        }
        const steer = () => {
          const { position: [x, , z], heading, speed } = game.rider()
          const seconds = game.gameTime() - started
          const on = z < 112 && seconds < 12
          const ahead = 8 + speed * 0.35
          const off = Math.atan2(game.lineAt(z + ahead) - x, ahead) - heading
          key('w', 'KeyW', on)
          key('a', 'KeyA', on && off > 0.06)
          key('d', 'KeyD', on && off < -0.06)
          key('e', 'KeyE', on && carve)
          if (on) requestAnimationFrame(steer)
          else resolve(seconds)
        }
        steer()
      }), carve)
      await page.screenshot({ path: `${SHOT_DIR}/${carve ? 'glacierCarved' : 'glacierPlain'}.png` })
      return seconds
    }
    const plain = await run(false)
    const carved = await run(true)
    console.log(`  glacier: ${plain.toFixed(1)} s plain, ${carved.toFixed(1)} s carved`)
    assert(carved < plain * 0.85, `a groove should be faster: ${carved} s, not ${plain}`)
    // On ice nobody has ridden: the board's own trail is drawn but not felt.
    await page.evaluate(() => window.__snowvr.teleport(window.__snowvr.lineAt(270), 262))
    await play(page, 0.3)
    await page.evaluate(() => window.__snowvr.cast('carve', window.__snowvr.lineAt(272), 272, 0, 1))
    await play(page, 1.2)
    const { apart, deepest } = await page.evaluate(() => {
      const gaps = []
      let deepest = 0
      for (let z = 274; z < 286; z += 1) {
        for (let side = -5; side <= 5; side += 1) {
          const { gpu, cpu } = window.__snowvr.sampleSnow(window.__snowvr.lineAt(272) + side, z)
          gaps.push(Math.abs(gpu - cpu))
          deepest = Math.min(deepest, cpu)
        }
      }
      return { apart: gaps.sort((a, b) => a - b)[Math.floor(gaps.length * 0.9)], deepest }
    })
    assert(deepest < -0.5, `Carve should cut the ice, not ${deepest} m`)
    assert(apart < 0.15, `the groove drawn and the groove ridden should match, not differ by ${apart} m`)
    console.log(`  glacier: drawn and ridden ${apart.toFixed(3)} m apart, ${(-deepest).toFixed(1)} m deep`)
  },
  /** It wakes, and looms over a wall until a Push hits it. */
  async monster(page) {
    await playing(page, 'monster')
    const stage = (name) => page.waitForFunction((name) => window.__snowvr.chase().stage === name, name, { timeout: SLOWEST })
    await page.evaluate(() => window.__snowvr.teleport(0, 22))
    await stage('waking')
    await play(page, 1)
    await page.screenshot({ path: `${SHOT_DIR}/monsterWakes.png` })
    await page.evaluate(() => window.__snowvr.teleport(0, 184))
    await page.keyboard.down('w')
    await stage('ahead')
    await rideUntil(page, 194, 8)
    await page.keyboard.up('w')
    await page.screenshot({ path: `${SHOT_DIR}/monsterAhead.png` })
    await page.keyboard.press('2')
    await page.keyboard.press('e', { delay: 60 })
    await page.waitForFunction(() => window.__snowvr.chase().hits === 1, null, { timeout: SLOWEST })
    await page.waitForFunction(() => window.__snowvr.callout() === 'BOOYAH!', null, { timeout: SLOWEST })
  },
  /** Whoever stops is swallowed, put back, and left in peace. */
  async caught(page) {
    await playing(page, 'monster')
    await page.evaluate(() => window.__snowvr.teleport(window.__snowvr.lineAt(222), 222))
    await hold(page, 'w', 2)
    await page.keyboard.up('w')
    await page.waitForFunction(() => window.__snowvr.chase().danger > 0.8, null, { timeout: SLOWEST })
    await page.screenshot({ path: `${SHOT_DIR}/monsterNear.png` })
    await page.waitForFunction(() => window.__snowvr.chase().catches === 1, null, { timeout: SLOWEST })
    await play(page, 1.6)
    const { z, danger } = await page.evaluate(() => ({ z: window.__snowvr.rider().position[2], danger: window.__snowvr.chase().danger }))
    assert(z > 215 && z < 270, `the rider should be put back where they were, not at ${z}`)
    assert(danger < 0.4, `the monster should wait, but its danger is ${danger}`)
  },
  async woods(page) {
    await playing(page, 'woods')
    await play(page, 1)
  },
  /** Reaching the village finishes the level, opens the next, and is remembered. */
  async finish(page) {
    await playing(page, 'bowl')
    await page.evaluate(() => window.__snowvr.teleport(0, 452))
    await page.keyboard.down('w')
    await page.waitForSelector('.menu-results', { timeout: SLOWEST })
    await page.keyboard.up('w')
    const words = await page.locator('.menu').innerText()
    assert(words.includes('New power: Freeze!'), `the next power should be announced: ${words}`)
    const saved = await page.evaluate(() => localStorage.getItem('snowvr-progress'))
    assert(JSON.parse(saved).finished.includes('bowl'), `the level should be saved: ${saved}`)
    await page.screenshot({ path: `${SHOT_DIR}/results.png` })
    await page.getByRole('button', { name: 'Next level' }).click()
    await playing(page, 'woods')
    await play(page, 0.5)
  },
  /** J leaves the snow. */
  async jump(page) {
    await hold(page, 'w', 1)
    await page.keyboard.press('j', { delay: 60 })
    await page.waitForFunction(() => !window.__snowvr.rider().grounded, null, { timeout: SLOWEST })
    await play(page, 0.25)
  },
  /** The hidden tape is there to be seen, and touching it earns its star. */
  async tape(page) {
    await page.evaluate(() => window.__snowvr.teleport(24, 374))
    await play(page, 0.6)
    await page.screenshot({ path: `${SHOT_DIR}/tapeSeen.png` })
    await page.evaluate(() => window.__snowvr.teleport(24, 384))
    await play(page, 0.2)
    const stars = await page.evaluate(() => window.__snowvr.stars())
    assert(stars.includes('tape'), `touching the tape should earn its star, not ${stars}`)
    const callout = await page.evaluate(() => window.__snowvr.callout())
    assert(callout === 'MIXTAPE!', `finding the tape should be called out, not ${callout}`)
  },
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
    await page.waitForFunction(() => window.__snowvr?.gameTime?.() > 0.2, null, { timeout: 30000 })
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
  /** A flip and a spin together: the board comes off, and is back underfoot for the landing. */
  async signature(page) {
    await page.evaluate(() => window.__snowvr.teleport(0, 6))
    await page.evaluate(() => window.__snowvr.cast('raise', 0, 26, 0, 0.8))
    await play(page, 0.5)
    await page.keyboard.down('w')
    await page.waitForFunction(() => {
      const { grounded, position } = window.__snowvr.rider()
      return !grounded && position[2] > 26
    }, null, { timeout: SLOWEST })
    await page.keyboard.down('q')
    await page.keyboard.down(' ')
    await play(page, 0.1)
    await page.keyboard.up('q')
    await page.keyboard.up(' ')
    await play(page, 0.2)
    await page.screenshot({ path: `${SHOT_DIR}/signatureAir.png` })
    await page.waitForFunction(() => window.__snowvr.rider().grounded, null, { timeout: SLOWEST })
    await play(page, 0.1)
    const callout = await page.evaluate(() => window.__snowvr.callout())
    await page.keyboard.up('w')
    assert(callout === 'BELLY SLIDE!', `Kelly's own trick should be named, not ${callout}`)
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
    await page.waitForFunction((files) => window.__snowvr.sounds().ready === files, SOUND_FILES, { timeout: 30000 })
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
  // Its dent is 0.14 m deep and slowly refills, so a busy machine may look late. Untouched snow is 0.
  Push: ['2', ({ lowest }) => lowest < -0.04],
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

for (const name of !USE_GPU ? [] : Object.keys(QUERIES).filter((one) => /\d/.test(one))) {
  const [, id, z] = name.match(/^([a-z]+)(\d+)$/)
  SCENARIOS[name] = async (page) => {
    await playing(page, id)
    await page.evaluate((to) => window.__snowvr.teleport(window.__snowvr.lineAt(to), to), Number(z))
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

  await SETUPS[name]?.(page)

  try {
    await page.goto(`${baseUrl}?dev=1${QUERIES[name] ?? '&level=mountain'}`)
    await loaded(page)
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
  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [name, act] = next
      const started = Date.now()
      const problems = await runScenario(browser, baseUrl, name, act)
      console.log(`${problems.length === 0 ? 'PASS' : 'FAIL'} ${name} (${Math.round((Date.now() - started) / 1000)} s)`)
      for (const problem of problems) console.log(`  ${problem}`)
      if (problems.length > 0) process.exitCode = 1
    }
  }
  await Promise.all(Array.from({ length: PARALLEL_PAGES }, worker))
} finally {
  await browser?.close()
  await new Promise((resolve) => server.httpServer.close(resolve))
}
