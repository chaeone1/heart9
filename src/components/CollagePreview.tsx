import { useEffect, useRef, useState } from 'react'
import { computeLayout, drawCell, drawWatermark, type CollageStyle } from '../lib/compose'
import { panCrop, zoomCrop, type Crop } from '../lib/crop'
import type { Shot, Shots } from '../lib/shot'

interface Props {
  shots: Shots
  style: CollageStyle
  selected: number | null
  onSelect: (i: number) => void
  onCrop: (i: number, crop: Crop) => void
  /** Latest shot getter so rapid pointer events never use stale crops. */
  getShot: (i: number) => Shot | null
  labelFor: (i: number) => string
  emptyLabel: string
}

interface CacheEntry {
  key: string
  canvas: HTMLCanvasElement
}

const cropKey = (s: Shot) => `${s.id}|${s.crop.zoom.toFixed(4)}|${s.crop.cx.toFixed(4)}|${s.crop.cy.toFixed(4)}`

/**
 * Live preview drawn with the same functions as the exported file, so what you
 * see is what you save. Each cell is cached; while dragging only that cell is
 * re-rendered (and re-filtered).
 */
export function CollagePreview({ shots, style, selected, onSelect, onCrop, getShot, labelFor, emptyLabel }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const cache = useRef<Map<number, CacheEntry>>(new Map())
  const [px, setPx] = useState(0)

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const measure = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5)
      setPx(Math.max(1, Math.round(el.clientWidth * dpr)))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !px) return
    if (canvas.width !== px) {
      canvas.width = px
      canvas.height = px
    }
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const { gap, cells } = computeLayout(px, style.gap)
    ctx.fillStyle = style.frameColor
    ctx.fillRect(0, 0, px, px)
    cells.forEach((rect, i) => {
      const shot = shots[i]
      const key = shot ? `${cropKey(shot)}|${style.filter}|${rect.w}x${rect.h}` : `empty|${rect.w}x${rect.h}`
      let entry = cache.current.get(i)
      if (!entry || entry.key !== key) {
        const c = entry?.canvas ?? document.createElement('canvas')
        c.width = rect.w
        c.height = rect.h
        const cctx = c.getContext('2d', { willReadFrequently: true })!
        drawCell(cctx, shot, { x: 0, y: 0, w: rect.w, h: rect.h }, style.filter)
        entry = { key, canvas: c }
        cache.current.set(i, entry)
      }
      ctx.drawImage(entry.canvas, rect.x, rect.y)
    })
    if (style.watermark) drawWatermark(ctx, px, gap)
  }, [shots, style, px])

  // ---- gestures on the selected cell
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const pinch = useRef<{ dist: number; zoom: number } | null>(null)
  // Crop applied by the last gesture event; React may not have re-rendered yet.
  const live = useRef<{ i: number; id: string; crop: Crop; at: number } | null>(null)
  const baseCrop = (i: number, shot: Shot): Crop => {
    const l = live.current
    return l && l.i === i && l.id === shot.id && performance.now() - l.at < 250 ? l.crop : shot.crop
  }
  const apply = (i: number, shot: Shot, crop: Crop) => {
    live.current = { i, id: shot.id, crop, at: performance.now() }
    onCrop(i, crop)
  }

  const layout = computeLayout(1000, style.gap)
  const pct = (v: number) => `${v / 10}%`

  const cellSizeCss = () => (wrapRef.current?.clientWidth ?? 300) * (layout.cells[0].w / 1000)

  const onPointerDown = (i: number) => (e: React.PointerEvent) => {
    if (selected !== i) return
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()]
      const shot = getShot(i)
      pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom: shot ? baseCrop(i, shot).zoom : 1 }
    }
  }

  const onPointerMove = (i: number) => (e: React.PointerEvent) => {
    const prev = pointers.current.get(e.pointerId)
    if (!prev || selected !== i) return
    const shot = getShot(i)
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (!shot) return
    if (pointers.current.size >= 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()]
      const dist = Math.hypot(a.x - b.x, a.y - b.y)
      apply(i, shot, zoomCrop(shot.width, shot.height, baseCrop(i, shot), (pinch.current.zoom * dist) / pinch.current.dist))
      return
    }
    const size = cellSizeCss()
    apply(i, shot, panCrop(shot.width, shot.height, baseCrop(i, shot), (e.clientX - prev.x) / size, (e.clientY - prev.y) / size))
  }

  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId)
    if (pointers.current.size < 2) pinch.current = null
  }

  const onWheel = (i: number) => (e: React.WheelEvent) => {
    if (selected !== i) return
    const shot = getShot(i)
    if (!shot) return
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const factor = Math.exp(-e.deltaY * 0.0015)
    const base = baseCrop(i, shot)
    apply(i, shot, zoomCrop(shot.width, shot.height, base, base.zoom * factor, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height))
  }

  // Prevent page scroll while zooming with the wheel over the selected cell.
  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const block = (e: WheelEvent) => {
      if ((e.target as HTMLElement).closest('[data-selected="true"]')) e.preventDefault()
    }
    el.addEventListener('wheel', block, { passive: false })
    return () => el.removeEventListener('wheel', block)
  }, [])

  return (
    <div ref={wrapRef} className="relative aspect-square w-full overflow-hidden rounded-[22px] shadow-lift" data-testid="collage">
      <canvas ref={canvasRef} className="absolute inset-0 block h-full w-full" />
      {layout.cells.map((c, i) => {
        const isSel = selected === i
        const shot = shots[i]
        return (
          <div
            key={i}
            role="button"
            tabIndex={0}
            aria-label={labelFor(i)}
            aria-pressed={isSel}
            data-cell={i}
            data-selected={isSel}
            onClick={() => onSelect(i)}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onSelect(i)}
            onPointerDown={onPointerDown(i)}
            onPointerMove={onPointerMove(i)}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onWheel={onWheel(i)}
            className={`absolute outline-none transition-shadow duration-200 ${
              isSel ? 'z-10 cursor-move shadow-[inset_0_0_0_3px_#D9677F] touch-none' : 'cursor-pointer hover:shadow-[inset_0_0_0_2px_rgba(255,255,255,0.8)]'
            }`}
            style={{ left: pct(c.x), top: pct(c.y), width: pct(c.w), height: pct(c.h) }}
          >
            {!shot && (
              <div className="flex h-full w-full flex-col items-center justify-center text-[11px] font-semibold text-ink-soft/80">
                <span className="text-lg font-extrabold text-pink-mid">{i + 1}</span>
                {emptyLabel}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
