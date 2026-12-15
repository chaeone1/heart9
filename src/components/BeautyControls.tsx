import type { ReactNode } from 'react'
import type { FaceModelState } from '../hooks/useFaceModel'
import { useI18n } from '../i18n'
import { NO_BEAUTY, needsFaces, type Beauty } from '../lib/beauty'

interface Props {
  beauty: Beauty
  onChange: (b: Beauty) => void
  model: FaceModelState
  /** Extra status line (e.g. "no face found in 2 photos"). */
  status?: ReactNode
  className?: string
}

/** The three retouch sliders, shared by the camera and the studio. */
export function BeautyControls({ beauty, onChange, model, status, className = '' }: Props) {
  const { t } = useI18n()
  const set = (patch: Partial<Beauty>) => onChange({ ...beauty, ...patch })
  const rows: { key: keyof Beauty; label: string }[] = [
    { key: 'smooth', label: t('beautySmooth') },
    { key: 'slim', label: t('beautySlim') },
    { key: 'eyes', label: t('beautyEyes') },
  ]
  return (
    <div className={`space-y-1.5 ${className}`} data-testid="beauty-controls">
      {rows.map(({ key, label }) => (
        <label key={key} className="flex items-center gap-3">
          <span className="w-[84px] shrink-0 text-[13px] font-bold">{label}</span>
          <input
            type="range"
            className="range min-w-0 flex-1"
            min={0}
            max={1}
            step={0.01}
            value={beauty[key]}
            aria-label={label}
            data-testid={`beauty-${key}`}
            onChange={(e) => set({ [key]: Number(e.target.value) })}
          />
          <span className="w-7 text-right text-xs tabular-nums text-ink-soft">{Math.round(beauty[key] * 100)}</span>
        </label>
      ))}
      <div className="flex min-h-7 items-center justify-between gap-2">
        <div className="text-[11px] leading-snug">
          {needsFaces(beauty) && model === 'loading' && (
            <span className="font-medium text-rose" data-testid="face-loading">
              {t('faceLoading')}
            </span>
          )}
          {needsFaces(beauty) && model === 'error' && <span className="font-medium text-rose">{t('faceError')}</span>}
          {model !== 'loading' && status}
        </div>
        <button
          type="button"
          onClick={() => onChange(NO_BEAUTY)}
          className="shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold text-ink-soft hover:bg-ink/5"
        >
          {t('beautyReset')}
        </button>
      </div>
    </div>
  )
}
