import { describeSnow, flipSnow, useSnowLab } from './snowLab'

/** On an ordinary screen: which snow is in view, what each costs, and a tap to flip. */
export function SnowLabBadge() {
  const lab = useSnowLab()
  if (lab.chosen.length === 0) return null
  const { before, after } = describeSnow(lab)
  return (
    <button type="button" className="overlay-panel lab-badge" aria-pressed={lab.showing} onClick={(event) => {
      flipSnow()
      // Space would press it again while riding.
      event.currentTarget.blur()
    }}>
      <span className={lab.showing ? '' : 'lit'}>{before}</span>
      <span className={lab.showing ? 'lit' : ''}>{after}</span>
      <small>Tap here or press B to flip</small>
    </button>
  )
}
