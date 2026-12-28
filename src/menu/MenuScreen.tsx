import { useEffect, useRef } from 'react'
import { levelOf } from '../levels/levels'
import { EFFECTS } from '../lab/snowLab'
import { SPOTS } from '../levels/spots'
import { nextLevel, starCount } from '../levels/progress'
import { POWERS } from '../powers/powers'
import { STARS, type StarId } from '../quests/stars'
import { COMFORTS } from '../xr/comfort'
import { characterCards, COMFORT_WORDS, HELP, levelCards, type MenuAction, type MenuState, openLevel, SNOW_WORDS, suggestedLevel } from './menu'

const picture = (file: string) => `${import.meta.env.BASE_URL}title/${file}`

export function Stars({ earned }: { readonly earned: readonly StarId[] }) {
  return (
    <span className="stars" role="img" aria-label={`${earned.length} of 3 stars`}>
      {STARS.map((star) => <span key={star} className={earned.includes(star) ? 'lit' : ''}>★</span>)}
    </span>
  )
}

interface MenuScreenProps {
  readonly menu: MenuState
  readonly onAct: (action: MenuAction) => void
  readonly onEnterVr: () => void
  readonly problem: string | null
}

/** The menu on an ordinary screen. The headset has its own, drawn on a panel. */
export function MenuScreen({ menu, onAct, onEnterVr, problem }: MenuScreenProps) {
  const { page, progress, canResume, loading } = menu
  const firstRef = useRef<HTMLButtonElement>(null)
  useEffect(() => firstRef.current?.focus({ preventScroll: true }), [page])
  const go = (to: MenuState['page']) => () => onAct({ type: 'page', page: to })
  const resume = canResume && (
    <button type="button" className="menu-btn main" onClick={() => onAct({ type: 'resume' })}>Keep riding</button>
  )

  return (
    <main className={`menu menu-${page}`} aria-busy={loading !== null}>
      {page === 'title' && (
        <>
          <h1 className="menu-hero"><img src={picture('hero.jpg')} alt="SnowVR" /></h1>
          <div className="menu-row">
            {resume}
            <button
              ref={firstRef}
              type="button"
              className={`menu-btn ${canResume ? '' : 'main'}`}
              onClick={() => onAct({ type: 'play', level: suggestedLevel(progress) })}
            >
              Play<small>{levelOf(suggestedLevel(progress)).name}</small>
            </button>
            <button type="button" className="menu-btn" onClick={go('levels')}>Levels</button>
            <button type="button" className="menu-btn" onClick={go('characters')}>
              Characters<small>{starCount(progress)} stars</small>
            </button>
            <button type="button" className="menu-btn" onClick={go('help')}>Controls</button>
            <button type="button" className="menu-btn" onClick={go('comfort')}>VR comfort</button>
            <button type="button" className="menu-btn vr" onClick={onEnterVr}>Enter VR</button>
          </div>
          {problem && <p className="menu-problem" role="alert">{problem}</p>}
          <footer className="menu-foot">
            <p className="menu-credit">Music and sound effects are machine-generated, with MiniMax-Music3 and Stable Audio 3.</p>
            <a className="menu-link" href="https://github.com/boxwrench/SnowVR" target="_blank" rel="noopener">See how it’s made on GitHub</a>
          </footer>
        </>
      )}

      {(page === 'levels' || page === 'characters' || page === 'help' || page === 'spots' || page === 'comfort' || page === 'snow') && (
        <header className="menu-head">
          <button ref={firstRef} type="button" className="menu-btn" onClick={go(page === 'spots' ? 'levels' : 'title')}>Back</button>
          <h1>{{ levels: 'Levels', characters: 'Characters', help: 'Controls', comfort: 'VR comfort', snow: 'Snow lab', spots: levelOf(menu.level).name }[page]}</h1>
          <span className="menu-total"><span className="stars"><span className="lit">★</span></span> {starCount(progress)}</span>
          {menu.testing && page !== 'snow' && <button type="button" className="menu-btn vr" onClick={go('snow')}>Snow lab</button>}
          {resume}
        </header>
      )}

      {page === 'levels' && (
        <div className="menu-grid">
          {levelCards(progress).map(({ level: one, stars, locked }) => (
            <button
              key={one.id}
              type="button"
              className="menu-card"
              disabled={locked !== null}
              onClick={() => onAct(openLevel(menu, one.id))}
            >
              <img src={picture(`${one.id}.jpg`)} alt="" />
              <b>{one.name}</b>
              <Stars earned={stars} />
              <span>{locked ?? one.words}</span>
            </button>
          ))}
        </div>
      )}

      {page === 'spots' && (
        <div className="menu-row">
          {SPOTS[menu.level].map((spot) => (
            <button key={spot.name} type="button" className="menu-btn" onClick={() => onAct({ type: 'play', level: menu.level, from: spot })}>
              {spot.name}<small>{POWERS.find(({ id }) => id === spot.power)?.name}</small>
            </button>
          ))}
          <button type="button" className="menu-btn vr" aria-pressed={menu.numbers} onClick={() => onAct({ type: 'numbers' })}>
            {menu.numbers ? 'Hide numbers' : 'Show numbers'}
          </button>
        </div>
      )}

      {page === 'characters' && (
        <div className="menu-grid">
          {characterCards(progress).map(({ character, locked, riding }) => (
            <button
              key={character.id}
              type="button"
              className={`menu-card ${locked ? 'shadow' : ''}`}
              disabled={locked !== null}
              aria-pressed={riding}
              onClick={() => onAct({ type: 'ride', character: character.id })}
            >
              <img src={picture(`${character.id}${locked ? '' : '-lit'}.webp`)} alt="" />
              <b>{character.name}</b>
              <em>{locked ?? (riding ? 'Riding now' : 'Choose')}</em>
              <span>{character.kind}, {character.style.toLowerCase()}. {character.perk}</span>
            </button>
          ))}
        </div>
      )}

      {page === 'comfort' && (
        <div className="menu-choices">
          <p>{COMFORT_WORDS}</p>
          {COMFORTS.map(({ id, name, words }) => (
            <button
              key={id}
              type="button"
              className={`menu-btn ${menu.comfort === id ? 'main' : ''}`}
              aria-pressed={menu.comfort === id}
              onClick={() => onAct({ type: 'comfort', comfort: id })}
            >
              {menu.comfort === id && '✓ '}{name}<small>{words}</small>
            </button>
          ))}
        </div>
      )}

      {page === 'snow' && (
        <div className="menu-choices">
          <p>{SNOW_WORDS}</p>
          {EFFECTS.map(({ id, name, words }) => (
            <button
              key={id}
              type="button"
              className={`menu-btn ${menu.snow.includes(id) ? 'main' : ''}`}
              aria-pressed={menu.snow.includes(id)}
              onClick={() => onAct({ type: 'snow', what: id })}
            >
              {menu.snow.includes(id) && '✓ '}{name}<small>{words}</small>
            </button>
          ))}
          <div className="menu-row">
            <button type="button" className="menu-btn" onClick={() => onAct({ type: 'snow', what: 'all' })}>All four</button>
            <button type="button" className="menu-btn" onClick={() => onAct({ type: 'snow', what: 'none' })}>None</button>
            <button type="button" className="menu-btn" onClick={go('levels')}>Levels</button>
          </div>
        </div>
      )}

      {page === 'help' && (
        <table className="menu-controls">
          <thead><tr><th scope="col">To</th><th scope="col">Keyboard</th><th scope="col">Quest</th></tr></thead>
          <tbody>
            {HELP.map(([what, hands, keys]) => <tr key={what}><th scope="row">{what}</th><td>{keys}</td><td>{hands}</td></tr>)}
          </tbody>
        </table>
      )}

      {page === 'results' && <Results menu={menu} onAct={onAct} />}

      {loading && <p className="menu-loading" role="status">{levelOf(loading).name}…</p>}
    </main>
  )
}

function Results({ menu: { level, news, progress }, onAct }: Pick<MenuScreenProps, 'menu' | 'onAct'>) {
  const next = nextLevel(progress, level)
  const power = POWERS.find(({ id }) => id === news?.power)
  const quests = { penguins: 'All 12 penguins', trick: levelOf(level).trick.words, tape: 'Hidden mixtape' }
  return (
    <>
      <h1>{levelOf(level).name} complete!</h1>
      <ul className="menu-quests">
        {STARS.map((star) => (
          <li key={star} className={news?.earned.includes(star) ? 'lit' : ''}><span aria-hidden="true">★</span>{quests[star]}</li>
        ))}
      </ul>
      {power && <p className="menu-power" style={{ color: power.color }}>New power: {power.name}!<small>{power.hint}</small></p>}
      {news?.rider && <p className="menu-power">{news.rider.name} wants to ride!<small>{news.rider.kind}, {news.rider.style.toLowerCase()}</small></p>}
      <div className="menu-row">
        {next && (
          <button type="button" className="menu-btn main" onClick={() => onAct({ type: 'play', level: next.id })}>
            Next level<small>{next.name}</small>
          </button>
        )}
        {news?.rider && (
          <button type="button" className="menu-btn" onClick={() => onAct({ type: 'page', page: 'characters' })}>Meet {news.rider.name}</button>
        )}
        <button type="button" className={`menu-btn ${next ? '' : 'main'}`} onClick={() => onAct({ type: 'play', level })}>Ride again</button>
        <button type="button" className="menu-btn" onClick={() => onAct({ type: 'page', page: 'levels' })}>Levels</button>
      </div>
    </>
  )
}
