import { useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { IconClose } from './Icons'

type Variant = 'primary' | 'soft' | 'ghost' | 'white'

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-rose text-white shadow-soft hover:bg-rose-deep active:bg-rose-deep',
  soft: 'bg-pink/70 text-ink hover:bg-pink active:bg-pink',
  ghost: 'bg-transparent text-ink hover:bg-ink/5 active:bg-ink/10',
  white: 'bg-white text-ink shadow-soft hover:bg-white/90 border border-line',
}

export function Button({
  variant = 'soft',
  className = '',
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      type="button"
      className={`inline-flex items-center justify-center gap-2 rounded-2xl px-5 py-3 font-semibold transition duration-200 active:scale-[0.97] disabled:opacity-45 disabled:active:scale-100 ${VARIANTS[variant]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  )
}

export function IconButton({
  label,
  className = '',
  children,
  active,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; active?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition duration-200 active:scale-90 disabled:opacity-40 ${className}`}
      {...rest}
    >
      {children}
    </button>
  )
}

/** Small pill used for camera options; shows an icon and a short label. */
export function Chip({
  icon,
  label,
  active,
  className = '',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { icon?: ReactNode; label: string; active?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold whitespace-nowrap transition duration-200 active:scale-95 ${
        active ? 'bg-rose text-white shadow-soft' : 'bg-white/85 text-ink border border-line'
      } ${className}`}
      {...rest}
    >
      {icon}
      <span>{label}</span>
    </button>
  )
}

export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  name,
}: {
  options: { value: T; label: ReactNode; sub?: ReactNode }[]
  value: T
  onChange: (v: T) => void
  name: string
}) {
  return (
    <div role="radiogroup" aria-label={name} className="flex gap-1 rounded-2xl bg-cream-deep/70 p-1">
      {options.map((o) => {
        const on = o.value === value
        return (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={`flex-1 rounded-xl px-2 py-2 text-sm font-semibold transition duration-200 ${
              on ? 'bg-white text-ink shadow-soft' : 'text-ink-soft hover:text-ink'
            }`}
          >
            <div>{o.label}</div>
            {o.sub && <div className="mt-0.5 text-[11px] font-normal text-ink-soft">{o.sub}</div>}
          </button>
        )
      })}
    </div>
  )
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl bg-white px-4 py-3 border border-line">
      <span className="text-sm font-semibold">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={`relative h-7 w-12 rounded-full transition duration-200 ${checked ? 'bg-rose' : 'bg-line'}`}
      >
        <span
          className={`absolute top-0.5 left-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform duration-200 ${
            checked ? 'translate-x-5' : ''
          }`}
        />
      </button>
    </label>
  )
}

export function Modal({
  open,
  onClose,
  children,
  title,
  closeLabel,
}: {
  open: boolean
  onClose: () => void
  children: ReactNode
  title?: string
  closeLabel: string
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])
  if (!open) return null
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-3 sm:items-center"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="animate-fade-up w-full max-w-lg rounded-3xl bg-cream p-5 shadow-lift safe-bottom"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-bold">{title}</h2>
          <IconButton label={closeLabel} onClick={onClose} className="bg-white/80 -mr-1">
            <IconClose size={20} />
          </IconButton>
        </div>
        {children}
      </div>
    </div>
  )
}

/** Transient message at the bottom of the screen. */
export function useToast() {
  const [msg, setMsg] = useState<string | null>(null)
  useEffect(() => {
    if (!msg) return
    const id = window.setTimeout(() => setMsg(null), 3200)
    return () => window.clearTimeout(id)
  }, [msg])
  const node = msg ? (
    <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[60] flex justify-center px-4" role="status" aria-live="polite">
      <div className="animate-fade-up max-w-md rounded-2xl bg-ink/90 px-4 py-3 text-center text-sm font-medium text-white shadow-lift">
        {msg}
      </div>
    </div>
  ) : null
  return { show: setMsg, node }
}
