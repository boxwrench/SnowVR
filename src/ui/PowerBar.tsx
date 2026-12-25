import { POWERS, type Power } from '../powers/powers'

interface PowerBarProps {
  readonly power: Power
  readonly onSelect: (power: Power) => void
}

export function PowerBar({ power, onSelect }: PowerBarProps) {
  return (
    <div className="overlay-panel spell-bar-overlay" role="toolbar" aria-label="Powers">
      {POWERS.map((option) => (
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
      ))}
    </div>
  )
}
