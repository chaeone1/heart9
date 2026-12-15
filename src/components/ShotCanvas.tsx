import { useEffect, useRef, useState } from 'react'
import { drawCell } from '../lib/compose'
import type { FilterId } from '../lib/filters'
import type { Shot } from '../lib/shot'

/** Renders a shot with its crop (and optionally a filter) at the element's real pixel size. */
export function ShotCanvas({ shot, filter = 'original', className = '' }: { shot: Shot; filter?: FilterId; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [px, setPx] = useState(0)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 3)
      setPx(Math.max(1, Math.round(el.clientWidth * dpr)))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    const el = ref.current
    if (!el || !px) return
    el.width = px
    el.height = px
    const ctx = el.getContext('2d', { willReadFrequently: filter !== 'original' })
    if (!ctx) return
    drawCell(ctx, shot, { x: 0, y: 0, w: px, h: px }, filter)
  }, [shot, filter, px])

  return <canvas ref={ref} className={`block h-full w-full ${className}`} />
}
