import { CALLOUTS } from './callouts'

export const SHEET_COLUMNS = 2
export const SHEET_ROWS = CALLOUTS.length / SHEET_COLUMNS
export const CELL_WIDTH = 1024
export const CELL_HEIGHT = 256
/** Loaded by index.html; anything heavy will do if it is missing. */
export const CALLOUT_FONT = 'Chango'

const RAINBOW = ['#ff2fa8', '#ff7a2f', '#ffe93b', '#4dff88', '#23d9ff', '#9a5cff']
const TILT = -0.05

type Pen = CanvasRenderingContext2D

function star(pen: Pen, x: number, y: number, radius: number, color: string, turn = 0): void {
  pen.beginPath()
  for (let i = 0; i < 10; i += 1) {
    const reach = i % 2 === 0 ? radius : radius * 0.48
    const angle = turn - Math.PI / 2 + (i * Math.PI) / 5
    pen.lineTo(x + Math.cos(angle) * reach, y + Math.sin(angle) * reach)
  }
  pen.closePath()
  sticker(pen, color, radius)
}

function heart(pen: Pen, x: number, y: number, size: number, color: string): void {
  pen.beginPath()
  pen.moveTo(x, y + size * 0.9)
  pen.bezierCurveTo(x - size * 1.7, y - size * 0.2, x - size * 0.7, y - size * 1.2, x, y - size * 0.35)
  pen.bezierCurveTo(x + size * 0.7, y - size * 1.2, x + size * 1.7, y - size * 0.2, x, y + size * 0.9)
  pen.closePath()
  sticker(pen, color, size)
}

/** Fills the current path like a glossy sticker with a dark edge. */
function sticker(pen: Pen, color: string, size: number): void {
  pen.lineJoin = 'round'
  pen.lineWidth = size * 0.42
  pen.strokeStyle = '#2b0a5e'
  pen.stroke()
  pen.fillStyle = color
  pen.fill()
}

/** A repeatable scatter, so the sheet looks the same every time. */
function scatter(seed: number): () => number {
  let value = seed * 0.618 + 0.137
  return () => (value = (value * 9301 + 0.49297) % 1)
}

function drawCallout(pen: Pen, words: string, index: number): void {
  const random = scatter(index + 1)
  pen.save()
  pen.translate(CELL_WIDTH / 2, CELL_HEIGHT / 2)
  pen.rotate(TILT)
  pen.textAlign = 'center'
  pen.textBaseline = 'middle'
  pen.lineJoin = 'round'
  const font = (size: number) => `${size}px ${CALLOUT_FONT}, "Arial Black", system-ui, sans-serif`
  pen.font = font(100)
  const size = Math.min(132, (100 * 760) / pen.measureText(words).width)
  pen.font = font(size)
  const width = pen.measureText(words).width

  // Outside in: neon glow, white rim, deep purple edge.
  for (const [line, color] of [[0.5, '#ff4fc3'], [0.38, '#ffffff'], [0.26, '#2b0a5e']] as const) {
    pen.lineWidth = size * line
    pen.strokeStyle = color
    pen.strokeText(words, 0, 0)
  }
  const rainbow = pen.createLinearGradient(-width / 2, 0, width / 2, 0)
  RAINBOW.forEach((color, i) => rainbow.addColorStop(i / (RAINBOW.length - 1), color))
  pen.fillStyle = rainbow
  pen.fillText(words, 0, 0)

  // Leopard spots and a glossy top half, kept inside the letters.
  const patch = document.createElement('canvas')
  patch.width = CELL_WIDTH
  patch.height = CELL_HEIGHT
  const inside = patch.getContext('2d')
  if (inside) {
    inside.translate(CELL_WIDTH / 2, CELL_HEIGHT / 2)
    for (let i = 0; i < 90; i += 1) {
      const x = (random() - 0.5) * width
      const y = (random() - 0.1) * size * 0.5
      const radius = size * (0.03 + random() * 0.035)
      const turn = random() * Math.PI * 2
      inside.beginPath()
      inside.arc(x, y, radius, turn, turn + 4.6)
      inside.lineWidth = radius * 0.8
      inside.strokeStyle = 'rgba(70, 10, 120, 0.55)'
      inside.stroke()
    }
    const gloss = inside.createLinearGradient(0, -size * 0.45, 0, 0)
    gloss.addColorStop(0, 'rgba(255, 255, 255, 0.85)')
    gloss.addColorStop(1, 'rgba(255, 255, 255, 0.05)')
    inside.fillStyle = gloss
    inside.fillRect(-width / 2, -size / 2, width, size * 0.48)
    inside.globalCompositeOperation = 'destination-in'
    inside.font = pen.font
    inside.textAlign = 'center'
    inside.textBaseline = 'middle'
    inside.fillStyle = '#000'
    inside.fillText(words, 0, 0)
    pen.drawImage(patch, -CELL_WIDTH / 2, -CELL_HEIGHT / 2)
  }

  const edge = width / 2 + size * 0.42
  star(pen, -edge, -size * 0.25, 34, '#ffe93b', -0.3)
  star(pen, edge, size * 0.2, 36, '#23d9ff', 0.25)
  heart(pen, -edge + 8, size * 0.5, 18, '#ff2fa8')
  heart(pen, edge - 4, -size * 0.45, 19, '#ff7a2f')
  star(pen, -width * 0.2, -size * 0.72, 15, '#4dff88', 0.2)
  star(pen, width * 0.27, size * 0.74, 16, '#ffe93b', -0.2)
  pen.restore()
}

/** Every callout on one sheet, drawn once so that showing one costs nothing. */
export function drawCalloutSheet(canvas: HTMLCanvasElement): void {
  canvas.width = CELL_WIDTH * SHEET_COLUMNS
  canvas.height = CELL_HEIGHT * SHEET_ROWS
  const pen = canvas.getContext('2d')
  if (!pen) return
  CALLOUTS.forEach((words, i) => {
    pen.save()
    pen.beginPath()
    pen.rect((i % SHEET_COLUMNS) * CELL_WIDTH, Math.floor(i / SHEET_COLUMNS) * CELL_HEIGHT, CELL_WIDTH, CELL_HEIGHT)
    pen.clip()
    pen.translate((i % SHEET_COLUMNS) * CELL_WIDTH, Math.floor(i / SHEET_COLUMNS) * CELL_HEIGHT)
    drawCallout(pen, words, i)
    pen.restore()
  })
}
