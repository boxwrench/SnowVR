import { CALLOUT_FONT } from '../callouts/calloutSheet'
import { starCount } from '../levels/progress'
import { levelOf } from '../levels/levels'
import { POWERS } from '../powers/powers'
import { STARS } from '../quests/stars'
import { COMFORT_WORDS, HELP, type MenuState, SNOW_WORDS } from './menu'
import { PANEL_HEIGHT, PANEL_WIDTH, type PanelButton } from './panelLayout'

type Pen = CanvasRenderingContext2D
export type Pictures = ReadonlyMap<string, HTMLImageElement>

const NIGHT = '#1a0b45'
const TEAL = '#0fb5ae'
const PINK = '#ff2fa8'
const SUN = '#ffe45c'
const TITLES = { title: '', levels: 'Levels', characters: 'Characters', help: 'Controls', results: '', spots: '', comfort: 'Comfort', snow: 'Snow lab' }
const WORDS = 'Outfit, system-ui, sans-serif'

function drawCover(pen: Pen, image: HTMLImageElement, x: number, y: number, width: number, height: number, across = 0.5): void {
  const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight)
  const w = width / scale
  const h = height / scale
  pen.drawImage(image, (image.naturalWidth - w) * across, (image.naturalHeight - h) / 2, w, h, x, y, width, height)
}

function drawInside(pen: Pen, image: HTMLImageElement, x: number, y: number, width: number, height: number): void {
  const scale = Math.min(width / image.naturalWidth, height / image.naturalHeight)
  const w = image.naturalWidth * scale
  const h = image.naturalHeight * scale
  pen.drawImage(image, x + (width - w) / 2, y + (height - h) / 2, w, h)
}

export function drawStar(pen: Pen, x: number, y: number, radius: number, lit: boolean): void {
  pen.beginPath()
  for (let i = 0; i < 10; i += 1) {
    const reach = i % 2 === 0 ? radius : radius * 0.48
    const angle = -Math.PI / 2 + (i * Math.PI) / 5
    pen.lineTo(x + Math.cos(angle) * reach, y + Math.sin(angle) * reach)
  }
  pen.closePath()
  pen.lineJoin = 'round'
  pen.lineWidth = radius * 0.35
  pen.strokeStyle = '#2b0a5e'
  pen.stroke()
  pen.fillStyle = lit ? SUN : '#6a5a9c'
  pen.fill()
}

/** Largest size, up to `size`, at which the words fit. */
function fit(pen: Pen, words: string, font: string, size: number, width: number): void {
  pen.font = `${size}px ${font}`
  const wide = pen.measureText(words).width
  if (wide > width) pen.font = `${Math.floor((size * width) / wide)}px ${font}`
}

function drawButton(pen: Pen, button: PanelButton, pointed: boolean, pictures: Pictures): void {
  const { x, y, width, height, label, detail, look, locked } = button
  pen.save()
  pen.beginPath()
  pen.roundRect(x, y, width, height, 24)
  if (look !== 'card') {
    pen.fillStyle = look === 'main' ? (pointed ? '#ff62c0' : PINK) : pointed ? '#3a2a8c' : '#2b1a72'
    pen.fill()
    pen.lineWidth = pointed ? 8 : 4
    pen.strokeStyle = pointed ? SUN : '#8f7ae0'
    pen.stroke()
    pen.fillStyle = '#ffffff'
    pen.textAlign = 'center'
    pen.textBaseline = 'middle'
    fit(pen, label, CALLOUT_FONT, 40, width - 32)
    pen.fillText(label, x + width / 2, y + height * (detail ? 0.38 : 0.52))
    if (detail) {
      fit(pen, detail, WORDS, 28, width - 32)
      pen.fillText(detail, x + width / 2, y + height * 0.75)
    }
    pen.restore()
    return
  }

  pen.clip()
  pen.fillStyle = button.shadow ? TEAL : '#2b1a72'
  pen.fillRect(x, y, width, height)
  const foot = 88
  const image = button.picture ? pictures.get(button.picture) : undefined
  if (image) {
    if (button.shadow) drawInside(pen, image, x, y + 8, width, height - foot - 8)
    else drawCover(pen, image, x, y, width, height - foot)
  }
  pen.fillStyle = NIGHT
  pen.fillRect(x, y + height - foot, width, foot)
  pen.textBaseline = 'middle'
  pen.textAlign = 'left'
  pen.fillStyle = '#ffffff'
  fit(pen, label, CALLOUT_FONT, 32, width - (button.stars ? 150 : 32))
  pen.fillText(label, x + 16, y + height - foot + 28)
  pen.fillStyle = '#c9bdf2'
  fit(pen, detail ?? '', WORDS, 25, width - 32)
  pen.fillText(detail ?? '', x + 16, y + height - foot + 64)
  if (button.stars) {
    STARS.forEach((star, i) => drawStar(pen, x + width - 108 + i * 40, y + height - foot + 28, 15, button.stars!.includes(star)))
  }
  const notice = locked ?? button.badge
  if (notice) {
    if (locked && !button.shadow) {
      pen.fillStyle = 'rgba(26, 11, 69, 0.72)'
      pen.fillRect(x, y, width, height - foot)
    }
    pen.textAlign = 'center'
    pen.font = `600 30px ${WORDS}`
    const wide = pen.measureText(notice).width + 40
    pen.fillStyle = NIGHT
    pen.beginPath()
    pen.roundRect(x + width / 2 - wide / 2, y + 14, wide, 48, 24)
    pen.fill()
    pen.fillStyle = SUN
    pen.fillText(notice, x + width / 2, y + 39)
  }
  pen.restore()
  if (pointed) {
    pen.beginPath()
    pen.roundRect(x, y, width, height, 24)
    pen.lineWidth = 8
    pen.strokeStyle = SUN
    pen.stroke()
  }
}

function drawResults(pen: Pen, { news, level }: MenuState): void {
  pen.textAlign = 'center'
  pen.fillStyle = '#ffffff'
  fit(pen, `${levelOf(level).name} complete!`, CALLOUT_FONT, 80, PANEL_WIDTH - 120)
  pen.fillText(`${levelOf(level).name} complete!`, PANEL_WIDTH / 2, 130)
  const quests = { penguins: 'All 12 penguins', trick: levelOf(level).trick.words, tape: 'Hidden mixtape' }
  STARS.forEach((star, i) => {
    const x = PANEL_WIDTH * (0.2 + i * 0.3)
    drawStar(pen, x, 330, 92, news?.earned.includes(star) ?? false)
    pen.fillStyle = '#ffffff'
    fit(pen, quests[star], WORDS, 34, 400)
    pen.fillText(quests[star], x, 480)
  })
  const power = POWERS.find(({ id }) => id === news?.power)
  if (power) {
    pen.fillStyle = power.color
    pen.font = `64px ${CALLOUT_FONT}`
    pen.fillText(`New power: ${power.name}!`, PANEL_WIDTH / 2, 620)
    pen.fillStyle = '#ffffff'
    pen.font = `36px ${WORDS}`
    pen.fillText(power.hint, PANEL_WIDTH / 2, 700)
  }
  if (news?.rider) {
    pen.fillStyle = SUN
    pen.font = `44px ${CALLOUT_FONT}`
    pen.fillText(`${news.rider.name} wants to ride!`, PANEL_WIDTH / 2, power ? 765 : 640)
  }
}

export function drawPanel(
  canvas: HTMLCanvasElement,
  state: MenuState,
  buttons: readonly PanelButton[],
  pointed: PanelButton | null,
  pictures: Pictures,
): void {
  const pen = canvas.getContext('2d')
  if (!pen) return
  canvas.width = PANEL_WIDTH
  canvas.height = PANEL_HEIGHT
  pen.beginPath()
  pen.roundRect(0, 0, PANEL_WIDTH, PANEL_HEIGHT, 48)
  pen.clip()
  pen.fillStyle = NIGHT
  pen.fillRect(0, 0, PANEL_WIDTH, PANEL_HEIGHT)
  pen.textBaseline = 'middle'
  if (state.page === 'title') {
    const hero = pictures.get('hero.jpg')
    if (hero) drawCover(pen, hero, 0, 0, PANEL_WIDTH, PANEL_HEIGHT - 180, 0.1)
  } else if (state.page === 'results') {
    drawResults(pen, state)
  } else {
    pen.textAlign = 'left'
    pen.fillStyle = '#ffffff'
    pen.font = `56px ${CALLOUT_FONT}`
    pen.fillText(state.page === 'spots' ? levelOf(state.level).name : TITLES[state.page], 32, 62)
    drawStar(pen, PANEL_WIDTH - 130, 58, 28, true)
    pen.fillStyle = '#ffffff'
    pen.fillText(String(starCount(state.progress)), PANEL_WIDTH - 90, 62)
  }
  if (state.page === 'help') {
    HELP.filter(([, hands]) => hands).forEach(([what, hands], i) => {
      pen.fillStyle = SUN
      pen.font = `600 38px ${WORDS}`
      pen.fillText(what, 60, 160 + i * 76)
      pen.fillStyle = '#ffffff'
      pen.font = `38px ${WORDS}`
      pen.fillText(hands, 620, 160 + i * 76)
    })
  }
  if (state.page === 'comfort' || state.page === 'snow') {
    pen.textAlign = 'left'
    pen.fillStyle = '#ffffff'
    const words = state.page === 'snow' ? SNOW_WORDS : COMFORT_WORDS
    fit(pen, words, WORDS, 34, PANEL_WIDTH - 64)
    pen.fillText(words, 32, 142)
  }
  for (const button of buttons) drawButton(pen, button, button === pointed, pictures)
  if (state.loading) {
    pen.fillStyle = 'rgba(26, 11, 69, 0.85)'
    pen.fillRect(0, 0, PANEL_WIDTH, PANEL_HEIGHT)
    pen.fillStyle = SUN
    pen.textAlign = 'center'
    pen.textBaseline = 'middle'
    pen.font = `72px ${CALLOUT_FONT}`
    pen.fillText(`${levelOf(state.loading).name}…`, PANEL_WIDTH / 2, PANEL_HEIGHT / 2)
  }
}
