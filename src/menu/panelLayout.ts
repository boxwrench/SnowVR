import { nextLevel, starCount } from '../levels/progress'
import { levelOf } from '../levels/levels'
import { EFFECTS } from '../lab/snowLab'
import type { StarId } from '../quests/stars'
import { SPOTS } from '../levels/spots'
import { POWERS } from '../powers/powers'
import { COMFORTS } from '../xr/comfort'
import { characterCards, levelCards, type MenuAction, type MenuState, openLevel, type Page, suggestedLevel } from './menu'

export const PANEL_WIDTH = 1536
export const PANEL_HEIGHT = 960

export interface PanelButton {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
  readonly label: string
  readonly detail?: string
  /** Null for something locked, which is still worth pointing at. */
  readonly action: MenuAction | null
  readonly look: 'main' | 'plain' | 'card'
  /** Picture file in `public/title`, without its folder. */
  readonly picture?: string
  readonly shadow?: boolean
  readonly locked?: string | null
  /** A happier label in the same place. */
  readonly badge?: string | null
  readonly stars?: readonly StarId[]
}

const GAP = 32
const ROW_HEIGHT = 116

/** Buttons side by side along the bottom. */
function bottomRow(buttons: readonly Pick<PanelButton, 'label' | 'detail' | 'action' | 'look'>[]): PanelButton[] {
  const width = (PANEL_WIDTH - GAP * (buttons.length + 1)) / buttons.length
  return buttons.map((button, i) => ({
    ...button, x: GAP + i * (width + GAP), y: PANEL_HEIGHT - ROW_HEIGHT - GAP, width, height: ROW_HEIGHT,
  }))
}

/** Six cards in two rows, under a heading. */
function grid(cards: readonly Omit<PanelButton, 'x' | 'y' | 'width' | 'height' | 'look'>[]): PanelButton[] {
  const top = 116
  const width = (PANEL_WIDTH - GAP * 4) / 3
  const height = (PANEL_HEIGHT - top - ROW_HEIGHT - GAP * 3.5) / 2
  return cards.map((card, i) => ({
    ...card, look: 'card', x: GAP + (i % 3) * (width + GAP), y: top + Math.floor(i / 3) * (height + GAP * 0.75), width, height,
  }))
}

/** Up to eight wide buttons in two columns, under a heading. */
function list(buttons: readonly Pick<PanelButton, 'label' | 'detail' | 'action'>[]): PanelButton[] {
  const top = 116
  const width = (PANEL_WIDTH - GAP * 3) / 2
  const height = (PANEL_HEIGHT - top - ROW_HEIGHT - GAP * 5) / 4
  return buttons.map((button, i) => ({
    ...button, look: 'plain', x: GAP + (i % 2) * (width + GAP), y: top + Math.floor(i / 2) * (height + GAP), width, height,
  }))
}

const to = (label: string, page: Page) => ({ label, look: 'plain' as const, action: { type: 'page' as const, page } })

export function layoutPanel(state: MenuState): PanelButton[] {
  const { page, progress, canResume, level } = state
  const resume = canResume ? [{ label: 'Keep riding', look: 'main' as const, action: { type: 'resume' as const } }] : []
  if (page === 'title') {
    const next = suggestedLevel(progress)
    return [...bottomRow([
      ...resume,
      { label: 'Play', detail: levelOf(next).name, look: canResume ? 'plain' : 'main', action: { type: 'play', level: next } },
      to('Levels', 'levels'),
      { ...to('Characters', 'characters'), detail: `${starCount(progress)} stars` },
      to('Controls', 'help'),
    ]), { ...to('Comfort', 'comfort'), x: GAP, y: GAP, width: 300, height: 96 }]
  }
  if (page === 'levels') {
    return [
      ...grid(levelCards(progress).map(({ level: one, stars, locked }) => ({
        label: one.name, detail: one.words, picture: `${one.id}.jpg`, stars, locked,
        action: locked === null ? openLevel(state, one.id) : null,
      }))),
      ...bottomRow([...resume, ...(state.testing ? [to('Snow lab', 'snow')] : []), to('Back', 'title')]),
    ]
  }
  if (page === 'characters') {
    return [
      ...grid(characterCards(progress).map(({ character, locked, riding }) => ({
        label: character.name, detail: `${character.kind}, ${character.style.toLowerCase()}. ${character.perk}`, picture: `${character.id}${locked ? '' : '-lit'}.webp`,
        shadow: locked !== null, locked, badge: riding ? 'Riding now' : null,
        action: locked === null ? { type: 'ride' as const, character: character.id } : null,
      }))),
      ...bottomRow([...resume, to('Back', 'title')]),
    ]
  }
  if (page === 'spots') {
    return [
      ...list(SPOTS[level].map((spot) => ({
        label: spot.name, detail: POWERS.find(({ id }) => id === spot.power)?.name, action: { type: 'play' as const, level, from: spot },
      }))),
      ...bottomRow([
        ...resume, to('Levels', 'levels'), to('Characters', 'characters'), to('Snow lab', 'snow'),
        { label: state.numbers ? 'Hide numbers' : 'Show numbers', look: 'plain', action: { type: 'numbers' } },
      ]),
    ]
  }
  if (page === 'comfort') {
    const top = 190
    const height = (PANEL_HEIGHT - top - ROW_HEIGHT - GAP * 4) / 3
    return [
      ...COMFORTS.map(({ id, name, words }, i) => ({
        label: id === state.comfort ? `✓ ${name}` : name, detail: words, look: id === state.comfort ? 'main' as const : 'plain' as const,
        action: { type: 'comfort' as const, comfort: id }, x: GAP, y: top + i * (height + GAP), width: PANEL_WIDTH - GAP * 2, height,
      })),
      ...bottomRow([...resume, to('Back', 'title')]),
    ]
  }
  if (page === 'snow') {
    const top = 190
    const width = (PANEL_WIDTH - GAP * 3) / 2
    const height = (PANEL_HEIGHT - top - ROW_HEIGHT - GAP * 4) / 3
    const all = state.snow.length === EFFECTS.length
    return [
      ...[
        ...EFFECTS.map(({ id, name, words }) => ({ name, detail: words, on: state.snow.includes(id), what: id })),
        { name: 'All four', detail: 'Everything at once', on: all, what: 'all' as const },
        { name: 'None', detail: 'The snow as it is today', on: state.snow.length === 0, what: 'none' as const },
      ].map(({ name, detail, on, what }, i) => ({
        label: on ? `✓ ${name}` : name, detail, look: on ? 'main' as const : 'plain' as const, action: { type: 'snow' as const, what },
        x: GAP + (i % 2) * (width + GAP), y: top + Math.floor(i / 2) * (height + GAP), width, height,
      })),
      ...bottomRow([...resume, to('Levels', 'levels'), to('Back', 'title')]),
    ]
  }
  if (page === 'help') return bottomRow([...resume, to('Back', 'title')])
  const next = nextLevel(progress, level)
  return bottomRow([
    ...(next ? [{ label: 'Next level', detail: next.name, look: 'main' as const, action: { type: 'play' as const, level: next.id } }] : []),
    ...(state.news?.rider ? [{ label: `Meet ${state.news.rider.name}`, detail: state.news.rider.kind, look: 'plain' as const, action: { type: 'page' as const, page: 'characters' as const } }] : []),
    { label: 'Ride again', look: next ? 'plain' : 'main', action: { type: 'play', level } },
    to('Levels', 'levels'),
  ])
}

export function buttonAt(buttons: readonly PanelButton[], x: number, y: number): PanelButton | null {
  return buttons.find((one) => x >= one.x && x < one.x + one.width && y >= one.y && y < one.y + one.height) ?? null
}
