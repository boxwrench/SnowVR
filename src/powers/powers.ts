import type { PowerId } from '../snow/snowShape'

export interface Power {
  readonly id: PowerId
  readonly name: string
  readonly key: string
  /** A gesture is one sized cast; paint keeps flowing for as long as it is held. */
  readonly mode: 'gesture' | 'paint'
  readonly color: string
  readonly hint: string
}

export const POWERS: readonly Power[] = [
  { id: 'raise', name: 'Raise', key: '1', mode: 'gesture', color: '#ffd08a', hint: 'Heave up a ramp' },
  { id: 'push', name: 'Push', key: '2', mode: 'gesture', color: '#ff9a8a', hint: 'Blast a way through' },
  { id: 'carve', name: 'Carve', key: '3', mode: 'paint', color: '#b9a6ff', hint: 'Cut a banked channel' },
  { id: 'freeze', name: 'Freeze', key: '4', mode: 'paint', color: '#7fe9ff', hint: 'Lay fast ice, even over a gap' },
]
