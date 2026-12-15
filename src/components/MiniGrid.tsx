import type { Shots } from '../lib/shot'
import { GuideOverlay } from './GuideOverlay'
import { ShotCanvas } from './ShotCanvas'

interface Props {
  shots: Shots
  current: number
  onSelect?: (i: number) => void
  disabled?: boolean
  className?: string
  /** Larger cells show their number. */
  showNumbers?: boolean
  labelFor: (i: number) => string
}

/** 3×3 progress grid: captured photos, the heart hint for empty cells, current cell highlighted. */
export function MiniGrid({ shots, current, onSelect, disabled, className = '', showNumbers, labelFor }: Props) {
  return (
    <div className={`grid aspect-square grid-cols-3 gap-[3px] rounded-xl bg-white p-[3px] shadow-soft ${className}`} role="group">
      {shots.map((shot, i) => {
        const isCurrent = i === current
        return (
          <button
            key={i}
            type="button"
            data-cell={i}
            data-filled={shot ? 'true' : 'false'}
            aria-label={labelFor(i)}
            aria-current={isCurrent ? 'step' : undefined}
            disabled={disabled}
            onClick={() => onSelect?.(i)}
            className={`relative aspect-square overflow-hidden rounded-[6px] bg-blush transition duration-200 ${
              isCurrent ? 'ring-2 ring-rose ring-offset-1 ring-offset-white z-10' : ''
            } ${disabled ? '' : 'active:scale-95'}`}
          >
            {shot ? <ShotCanvas shot={shot} /> : <GuideOverlay index={i} variant="thumb" />}
            {showNumbers && (
              <span
                className={`absolute top-1 left-1 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[11px] font-bold ${
                  isCurrent ? 'bg-rose text-white' : 'bg-white/85 text-ink'
                }`}
              >
                {i + 1}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}
