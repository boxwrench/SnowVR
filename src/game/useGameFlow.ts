import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { commitCourse } from '../course/courseMap'
import { COURSE } from '../course/courseProfile'
import { COURSES, type CourseId } from '../course/courses'
import { chooseSnow, getSnowLab, startSnow, subscribeSnowLab } from '../lab/snowLab'
import { bakeGently } from '../levels/bakeGently'
import { type LevelId, levelOf } from '../levels/levels'
import { chooseRider, earnStar, finishLevel, learnedPowers, loadProgress, newRider, nextLevel, type Progress, riderOf, saveProgress } from '../levels/progress'
import type { Run } from '../levels/run'
import { everything, type Spot } from '../levels/spots'
import { createMenu, type MenuAction, type MenuState } from '../menu/menu'
import { type Power, POWERS } from '../powers/powers'
import type { StarId } from '../quests/stars'
import { installTestHook } from '../ui/testHook'
import { type ComfortId, loadComfort, saveComfort } from '../xr/comfort'

const QUERY = new URLSearchParams(window.location.search)
export const DEV = QUERY.get('dev') === '1'
/** `?test` opens every level, character and power, and saves nothing. */
export const TESTING = QUERY.has('test')
/** `?test&snow=powder,glints` arrives with those better-snow ideas switched on. */
if (TESTING) startSnow(QUERY.get('snow'))
/** `?dev=1&panel=1` shows the headset's menu on an ordinary screen. */
export const SHOW_PANEL = DEV && QUERY.get('panel') === '1'
/** `?dev=1&level=mountain` goes straight there, which the browser tests do. */
const STRAIGHT_TO = DEV && (QUERY.get('level') ?? '') in COURSES ? QUERY.get('level') as CourseId : null

/** Storage throws where it is switched off; progress then lasts until the page closes. */
function readProgress(): Progress {
  if (TESTING) return everything()
  try {
    return loadProgress(localStorage)
  } catch {
    return createMenu().progress
  }
}

function writeProgress(progress: Progress): void {
  if (TESTING) return
  try {
    saveProgress(progress, localStorage)
  } catch {
    // Nothing to do: it still counts for now.
  }
}

/** Kept even in playtest mode: it belongs to the player's stomach, not to the game. */
function readComfort(): ComfortId {
  try {
    return loadComfort(localStorage)
  } catch {
    return 'smooth'
  }
}

function writeComfort(comfort: ComfortId): void {
  try {
    saveComfort(comfort, localStorage)
  } catch {
    // Nothing to do: it still applies now.
  }
}

/**
 * Which level is being ridden, which menu is open, and what has been earned.
 * `onTeach` hears the power each run begins with, and must not change between renders.
 */
export function useGameFlow(onTeach: (power: Power) => void) {
  const [progress, setProgress] = useState(readProgress)
  const progressRef = useRef(progress)
  /** Null while riding. */
  const [menu, setMenu] = useState<MenuState | null>(() => (STRAIGHT_TO === 'mountain' ? null : createMenu(progressRef.current, TESTING)))
  const [numbers, setNumbers] = useState(DEV)
  const [comfort, setComfort] = useState(readComfort)
  const snow = useSyncExternalStore(subscribeSnowLab, () => getSnowLab().chosen)
  const [run, setRun] = useState<Run>({ level: 'mountain', count: 0 })
  const [course, setCourse] = useState<CourseId>('mountain')
  const startingRef = useRef(false)
  /** What had been earned when this run began. */
  const beforeRunRef = useRef(progress)
  const playing = menu === null
  const learned = useMemo(() => {
    const known = learnedPowers(progress, run.level)
    return POWERS.map(({ id }) => known.includes(id))
  }, [progress, run.level])

  const keep = useCallback((next: Progress) => {
    if (next === progressRef.current) return
    progressRef.current = next
    writeProgress(next)
    setProgress(next)
  }, [])

  const startLevel = useCallback(async (level: LevelId, from?: Spot) => {
    const wanted = levelOf(level).course
    if (wanted === null || startingRef.current) return
    startingRef.current = true
    try {
      if (COURSE !== COURSES[wanted]) {
        setMenu((now) => now && { ...now, loading: level })
        commitCourse(await bakeGently(COURSES[wanted]))
      }
      setCourse(wanted)
      beforeRunRef.current = progressRef.current
      setRun(({ count }) => ({ level, count: count + 1, from }))
      const taught = from?.power ?? levelOf(level).teaches
      const first = POWERS.find(({ id }) => id === taught) ?? POWERS[0]
      onTeach(first)
      setMenu(null)
    } finally {
      startingRef.current = false
    }
  }, [onTeach])

  const act = useCallback((action: MenuAction) => {
    if (startingRef.current) return
    if (action.type === 'play') void startLevel(action.level, action.from)
    else if (action.type === 'spots') setMenu((now) => now && { ...now, page: 'spots', level: action.level })
    else if (action.type === 'numbers') setNumbers((on) => !on)
    else if (action.type === 'comfort') {
      writeComfort(action.comfort)
      setComfort(action.comfort)
    } else if (action.type === 'snow') chooseSnow(action.what)
    else if (action.type === 'resume') setMenu(null)
    else if (action.type === 'ride') {
      keep(chooseRider(progressRef.current, action.character))
      setMenu((now) => now && { ...now, progress: progressRef.current })
    } else setMenu((now) => now && { ...now, page: action.page })
  }, [keep, startLevel])

  const toggleMenu = useCallback(() => {
    if (startingRef.current) return
    setMenu((now) => {
      if (now === null) return { ...createMenu(progressRef.current, TESTING), page: TESTING ? 'spots' : 'title', level: run.level, canResume: true }
      return now.canResume ? null : now
    })
  }, [run.level])

  const keepStar = useCallback((star: StarId) => keep(earnStar(progressRef.current, run.level, star)), [keep, run.level])

  const runOver = useCallback(() => {
    const before = progressRef.current
    keep(finishLevel(before, run.level))
    const after = progressRef.current
    const opened = nextLevel(before, run.level) ? null : nextLevel(after, run.level)
    setMenu({
      ...createMenu(after, TESTING),
      page: 'results',
      level: run.level,
      news: { power: opened?.teaches ?? null, opened: opened?.id ?? null, earned: after.stars[run.level] ?? [], rider: newRider(beforeRunRef.current, after) },
    })
  }, [keep, run.level])

  useEffect(() => {
    if (STRAIGHT_TO && STRAIGHT_TO !== 'mountain') void startLevel(STRAIGHT_TO)
  }, [startLevel])
  useEffect(() => installTestHook({
    stars: () => progressRef.current.stars[run.level] ?? [],
  }), [run.level])

  const shown = useMemo(() => menu && { ...menu, numbers, comfort, snow }, [comfort, menu, numbers, snow])
  return { menu: shown, numbers, comfort, character: riderOf(progress), run, course, playing, learned, act, toggleMenu, keepStar, runOver }
}
