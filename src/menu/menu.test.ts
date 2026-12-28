import { describe, expect, it } from 'vitest'
import { CHARACTERS } from '../character/characters'
import { LEVELS } from '../levels/levels'
import { createProgress, earnStar, finishLevel } from '../levels/progress'
import { everything, SPOTS } from '../levels/spots'
import { createMenu, levelCards, characterCards, type MenuState, PAGES, suggestedLevel } from './menu'
import { buttonAt, layoutPanel, PANEL_HEIGHT, PANEL_WIDTH } from './panelLayout'

const fresh = createProgress()
const done = earnStar(earnStar(finishLevel(fresh, 'bowl'), 'bowl', 'tape'), 'bowl', 'trick')

describe('the menu', () => {
  it('offers the first level not finished yet, then the last one', () => {
    expect(suggestedLevel(fresh)).toBe('bowl')
    expect(suggestedLevel(done)).toBe('woods')
    expect(suggestedLevel(finishLevel(done, 'woods'))).toBe('canyon')
    expect(suggestedLevel(finishLevel(finishLevel(done, 'woods'), 'canyon'))).toBe('glacier')
  })

  it('says why a level is locked', () => {
    const why = (progress: typeof fresh) => levelCards(progress).map(({ locked }) => locked)
    expect(why(fresh)).toEqual([null, 'Finish Powder Bowl first', 'Finish Pillow Woods first', 'Finish Boulder Canyon first', 'Finish Glacier Gulch first', null])
    expect(why(done)[1]).toBeNull()
  })

  it('says how far off each character is, and never promises one that is not made', () => {
    const [penguin, fox, hare] = characterCards(done)
    expect(penguin.locked).toBeNull()
    expect(fox.locked).toBeNull()
    expect(fox.riding).toBe(false)
    expect(penguin.riding).toBe(true)
    expect(hare.locked).toBe('4 stars')
  })
})

describe('the panel in the headset', () => {
  const states: MenuState[] = PAGES.flatMap((page) => [fresh, done].flatMap((progress) => [false, true].map((canResume) => ({
    ...createMenu(), page, progress, canResume, level: 'bowl' as const,
    news: page === 'results' ? { power: 'freeze' as const, opened: 'woods' as const, earned: ['tape' as const], rider: CHARACTERS[1] } : null,
  }))))

  it('keeps every button inside, apart, and big enough to point at', () => {
    for (const state of states) {
      const buttons = layoutPanel(state)
      for (const [i, a] of buttons.entries()) {
        expect(a.x).toBeGreaterThanOrEqual(0)
        expect(a.y).toBeGreaterThanOrEqual(0)
        expect(a.x + a.width).toBeLessThanOrEqual(PANEL_WIDTH)
        expect(a.y + a.height).toBeLessThanOrEqual(PANEL_HEIGHT)
        expect(Math.min(a.width, a.height)).toBeGreaterThanOrEqual(80)
        for (const b of buttons.slice(i + 1)) {
          const apart = a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y
          expect(apart, `${state.page}: ${a.label} and ${b.label}`).toBe(true)
        }
      }
    }
  })

  it('always leaves a way on', () => {
    for (const state of states) {
      expect(layoutPanel(state).filter(({ action }) => action !== null).length, state.page).toBeGreaterThan(0)
    }
  })

  it('goes to any place in a level, but only in playtest mode', () => {
    const first = (state: MenuState) => layoutPanel(state)[0].action
    const levels = { ...createMenu(everything()), page: 'levels' as const }
    expect(first(levels)).toEqual({ type: 'play', level: 'bowl' })
    expect(first({ ...levels, testing: true })).toEqual({ type: 'spots', level: 'bowl' })
    for (const { id } of LEVELS) {
      const buttons = layoutPanel({ ...createMenu(everything(), true), page: 'spots', level: id, canResume: true })
      for (const spot of SPOTS[id]) expect(buttons.map(({ action }) => action)).toContainEqual({ type: 'play', level: id, from: spot })
    }
  })

  it('changes character from a card, but not to a locked one', () => {
    const actions = (progress: typeof fresh) =>
      layoutPanel({ ...createMenu(), page: 'characters', progress }).filter(({ look }) => look === 'card').map(({ action }) => action)
    expect(actions(fresh)).toEqual([{ type: 'ride', character: 'penguin' }, null, null, null, null, null])
    expect(actions(done)[1]).toEqual({ type: 'ride', character: 'fox' })
  })

  it('offers comfort from the title, and marks the one in use', () => {
    const page = { type: 'page', page: 'comfort' }
    for (const canResume of [false, true]) {
      expect(layoutPanel({ ...createMenu(), canResume }).map(({ action }) => action)).toContainEqual(page)
    }
    const choices = layoutPanel({ ...createMenu(), page: 'comfort', comfort: 'blink' }).filter(({ action }) => action?.type === 'comfort')
    expect(choices.map(({ action }) => action)).toEqual(['smooth', 'blink', 'steady'].map((comfort) => ({ type: 'comfort', comfort })))
    expect(choices.map(({ label }) => label)).toEqual(['Smooth', '✓ Blink', 'Steady'])
  })

  it('offers the snow lab only in playtest mode, and marks what is on', () => {
    const page = { type: 'page', page: 'snow' }
    const actions = (state: MenuState) => layoutPanel(state).map(({ action }) => action)
    for (const at of ['levels', 'spots'] as const) {
      expect(actions({ ...createMenu(everything(), true), page: at, canResume: true })).toContainEqual(page)
    }
    for (const at of PAGES.filter((one) => one !== 'spots')) {
      expect(actions({ ...createMenu(), page: at }), at).not.toContainEqual(page)
    }
    const marked = (snow: MenuState['snow']) => layoutPanel({ ...createMenu(), page: 'snow', snow })
      .filter(({ label }) => label.startsWith('✓')).map(({ label }) => label)
    expect(marked([])).toEqual(['✓ None'])
    expect(marked(['glints', 'glow'])).toEqual(['✓ Rainbow glints', '✓ Glowing walls'])
    expect(marked(['powder', 'glints', 'drift', 'glow'])).toContain('✓ All four')
  })

  it('starts a level from its card, but not a locked one', () => {
    const buttons = layoutPanel({ ...createMenu(), page: 'levels', progress: fresh })
    const card = (name: string) => buttons.find(({ label }) => label === name)!
    const press = ({ x, y, width, height }: { x: number; y: number; width: number; height: number }) =>
      buttonAt(buttons, x + width / 2, y + height / 2)?.action
    expect(press(card('Powder Bowl'))).toEqual({ type: 'play', level: 'bowl' })
    expect(press(card('Pillow Woods'))).toBeNull()
    expect(buttonAt(buttons, 1, 1)).toBeNull()
    expect(LEVELS.every(({ name }) => card(name))).toBe(true)
  })
})
