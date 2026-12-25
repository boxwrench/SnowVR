import { FULL_FLOCK } from '../penguins/love'
import type { StarId } from './stars'

/** Stars of this run, on an ordinary screen. */
export function QuestBar({ earned, following, trick, onMenu }: {
  readonly earned: ReadonlySet<StarId>
  readonly following: number
  readonly trick: string
  readonly onMenu: () => void
}) {
  const rows: readonly (readonly [StarId, string])[] = [
    ['penguins', `Penguins ${Math.min(following, FULL_FLOCK)}/${FULL_FLOCK}`], ['trick', trick], ['tape', 'Find the hidden mixtape'],
  ]
  return (
    <aside className="overlay-panel quest-bar">
      <button type="button" onClick={onMenu}>Menu</button>
      <ul>
        {rows.map(([star, words]) => (
          <li key={star} className={earned.has(star) ? 'lit' : ''}><span aria-hidden="true">★</span>{words}</li>
        ))}
      </ul>
    </aside>
  )
}
