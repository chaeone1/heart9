import {
  BAND_WIDTH,
  BIG_HEART_PATH,
  CELL_GUIDES,
  MINI_BAND_WIDTH,
  MINI_HEART_PATH,
  cellViewBox,
} from '../lib/heartGuide'

interface Props {
  index: number
  opacity?: number
  /** 'camera' = full guide on the live preview, 'thumb' = light hint in small cells. */
  variant?: 'camera' | 'thumb'
  className?: string
  fingertipLabel?: string
}

/**
 * Draws this cell's slice of the big heart. Purely DOM/SVG layered over the
 * video, so it can never end up in the captured photo.
 */
export function GuideOverlay({ index, opacity = 0.85, variant = 'camera', className = '', fingertipLabel }: Props) {
  const guide = CELL_GUIDES[index]
  const paths = guide.paths.map((p) => (p === 'big' ? BIG_HEART_PATH : MINI_HEART_PATH))
  const band = guide.paths[0] === 'mini' ? MINI_BAND_WIDTH : BAND_WIDTH

  if (variant === 'thumb') {
    return (
      <svg viewBox={cellViewBox(index)} className={`pointer-events-none absolute inset-0 h-full w-full ${className}`} aria-hidden="true">
        {paths.map((d) => (
          <path key={d} d={d} fill="none" stroke="#EFA7B5" strokeWidth={band * 0.6} strokeLinecap="round" opacity={0.9} />
        ))}
      </svg>
    )
  }

  return (
    <svg
      viewBox={cellViewBox(index)}
      className={`pointer-events-none absolute inset-0 h-full w-full transition-opacity duration-300 ${className}`}
      style={{ opacity }}
      role="img"
      aria-label={fingertipLabel}
    >
      {/* soft white halo keeps the band readable on dark and bright backgrounds */}
      {paths.map((d) => (
        <path key={`h${d}`} d={d} fill="none" stroke="#fff" strokeOpacity={0.35} strokeWidth={band + 2.4} strokeLinecap="round" strokeLinejoin="round" />
      ))}
      {/* the hand zone */}
      {paths.map((d) => (
        <path key={`b${d}`} d={d} fill="none" stroke="#EFA7B5" strokeOpacity={0.55} strokeWidth={band} strokeLinecap="round" strokeLinejoin="round" />
      ))}
      {/* the edge of the hand should follow this line */}
      {paths.map((d) => (
        <path
          key={`c${d}`}
          d={d}
          fill="none"
          stroke="#fff"
          strokeWidth={0.9}
          strokeDasharray="2.6 2.2"
          strokeLinecap="round"
        />
      ))}
      {guide.fingertips.map((p, i) => (
        <g key={i}>
          <circle cx={p.x} cy={p.y} r={4.2} fill="#D9677F" opacity={0.35} className="animate-pulse-dot origin-center [transform-box:fill-box]" />
          <circle cx={p.x} cy={p.y} r={2.3} fill="#fff" stroke="#D9677F" strokeWidth={1.1} />
        </g>
      ))}
    </svg>
  )
}

/** The whole heart on a 3×3 board – used on the home screen and as a mini map. */
export function HeartBoard({
  highlight,
  filled,
  className = '',
}: {
  highlight?: number
  filled?: boolean[]
  className?: string
}) {
  return (
    <svg viewBox="0 0 300 300" className={className} aria-hidden="true">
      {CELL_GUIDES.map((g) => (
        <rect
          key={g.index}
          x={g.col * 100 + 3}
          y={g.row * 100 + 3}
          width={94}
          height={94}
          rx={12}
          fill={g.index === highlight ? '#F7D6DC' : filled?.[g.index] ? '#F3E3D3' : '#FFFFFF'}
          stroke={g.index === highlight ? '#D9677F' : '#EADFD6'}
          strokeWidth={g.index === highlight ? 3 : 1.5}
        />
      ))}
      <path d={BIG_HEART_PATH} fill="none" stroke="#EFA7B5" strokeWidth={14} strokeLinecap="round" strokeLinejoin="round" />
      <path d={MINI_HEART_PATH} fill="none" stroke="#EFA7B5" strokeWidth={9} strokeLinejoin="round" />
      <path d={BIG_HEART_PATH} fill="none" stroke="#D9677F" strokeWidth={2} strokeDasharray="5 5" />
      <path d={MINI_HEART_PATH} fill="none" stroke="#D9677F" strokeWidth={1.6} strokeDasharray="4 4" />
    </svg>
  )
}
