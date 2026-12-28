import { useSyncExternalStore } from 'react'

/** Ideas for better snow, each of which can be tried alone. Only playtest mode offers them. */
export const EFFECTS = [
  { id: 'powder', name: 'Billowing powder', words: 'Spray becomes sunlit clouds, clumps and grains' },
  { id: 'glints', name: 'Rainbow glints', words: 'Sparkles split into colors, and a few blaze' },
  { id: 'drift', name: 'Blowing snow', words: 'Ribbons stream over the ground and off the crests' },
  { id: 'glow', name: 'Glowing walls', words: 'Sun soaks blue through ridges and trench sides' },
] as const
export type EffectId = typeof EFFECTS[number]['id']

/** 1 while an effect is in view. Shared by every material that draws one, so a flip needs no rebuilding. */
export const LAB_UNIFORMS: Record<EffectId, { value: number }> = {
  powder: { value: 0 }, glints: { value: 0 }, drift: { value: 0 }, glow: { value: 0 },
}

export interface Cost {
  /** Mean milliseconds between frames. */
  readonly frame: number
  /** Mean milliseconds of drawing, where the browser will say. */
  readonly gpu: number | null
  readonly reports: number
}

export interface SnowLab {
  readonly chosen: readonly EffectId[]
  /** False while the snow as it was is in view, for comparison. */
  readonly showing: boolean
  readonly cost: { readonly before: Cost; readonly after: Cost }
}

const UNMEASURED: Cost = { frame: 0, gpu: null, reports: 0 }
const START: SnowLab = { chosen: [], showing: false, cost: { before: UNMEASURED, after: UNMEASURED } }

let lab = START
/** The report that straddles a change belongs to neither side. */
let straddles = true
const listeners = new Set<() => void>()

function set(next: SnowLab): void {
  lab = next
  for (const { id } of EFFECTS) LAB_UNIFORMS[id].value = next.showing && next.chosen.includes(id) ? 1 : 0
  listeners.forEach((listener) => listener())
}

export const getSnowLab = (): SnowLab => lab

function show(wanted: readonly EffectId[]): void {
  straddles = true
  const chosen = EFFECTS.map(({ id }) => id).filter((id) => wanted.includes(id))
  set({ chosen, showing: chosen.length > 0, cost: { ...lab.cost, after: UNMEASURED } })
}

/** Adds an effect to the mix or takes it out, and shows the result. */
export function chooseSnow(what: EffectId | 'all' | 'none'): void {
  if (what === 'all') show(EFFECTS.map(({ id }) => id))
  else if (what === 'none') show([])
  else show(lab.chosen.includes(what) ? lab.chosen.filter((id) => id !== what) : [...lab.chosen, what])
}

/** Between the snow as it was and the chosen mix. */
export function flipSnow(): void {
  if (lab.chosen.length === 0) return
  straddles = true
  set({ ...lab, showing: !lab.showing })
}

const mean = (old: number, reports: number, value: number) => (old * reports + value) / (reports + 1)

/** Adds one report of what frames cost to the side in view. */
export function recordCost(frame: number, gpu: number | null): void {
  if (lab.chosen.length === 0) return
  if (straddles) {
    straddles = false
    return
  }
  const side = lab.showing ? 'after' : 'before'
  const old = lab.cost[side]
  set({
    ...lab,
    cost: {
      ...lab.cost,
      [side]: {
        frame: mean(old.frame, old.reports, frame),
        gpu: gpu === null ? old.gpu : old.gpu === null ? gpu : mean(old.gpu, old.reports, gpu),
        reports: old.reports + 1,
      },
    },
  })
}

/** `?test&snow=powder,glints` arrives with a mix chosen; `all` is every one. */
export function readSnow(words: string | null): EffectId[] {
  const wanted = (words ?? '').split(',')
  return EFFECTS.map(({ id }) => id).filter((id) => wanted.includes('all') || wanted.includes(id))
}

export function startSnow(words: string | null): void {
  show(readSnow(words))
}

export function resetSnowLab(): void {
  straddles = true
  set(START)
}

export function subscribeSnowLab(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useSnowLab(): SnowLab {
  return useSyncExternalStore(subscribeSnowLab, getSnowLab, getSnowLab)
}

/** What is in view, and what each side costs, for the badge and the headset's numbers. */
export function describeSnow({ chosen, cost }: SnowLab): { before: string; after: string } {
  const words = ({ frame, gpu, reports }: Cost) => (reports === 0 ? 'not measured yet'
    : `${frame.toFixed(1)} ms${gpu === null ? '' : `, drawing ${gpu.toFixed(1)} ms`}`)
  const names = chosen.length === EFFECTS.length ? 'All four'
    : EFFECTS.filter(({ id }) => chosen.includes(id)).map(({ name }) => name).join(' + ')
  return { before: `A  Today’s snow: ${words(cost.before)}`, after: `B  ${names}: ${words(cost.after)}` }
}
