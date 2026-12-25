import { POWERS, type Power } from '../powers/powers'

interface PowerBarProps {
  readonly power: Power
  /** In the order of `POWERS`. */
  readonly learned: readonly boolean[]
  readonly onSelect: (power: Power) => void
}

export function PowerBar({ power, learned, onSelect }: PowerBarProps) {
  return (
    <div className="overlay-panel spell-bar-overlay" role="toolbar" aria-label="Powers">
      {POWERS.map((option, i) => (learned[i] ? (
        <button
          key={option.id}
          type="button"
          className={`spell-btn ${power.id === option.id ? 'active' : ''}`}
          style={{ borderColor: power.id === option.id ? option.color : undefined }}
          title={option.hint}
          onClick={() => onSelect(option)}
        >
          <span className="spell-key" style={{ color: option.color }}>{option.key}</span>
          <span>{option.name}</span>
        </button>
      ) : (
        <span key={option.id} className="spell-btn unknown" title="Learned on a later level">?</span>
      )))}
    </div>
  )
}
