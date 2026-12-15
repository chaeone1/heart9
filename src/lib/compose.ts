import { cropRect } from './crop'
import { filterRegion, type FilterId } from './filters'
import type { Shot, Shots } from './shot'

export type GapKind = 'none' | 'thin' | 'thick'

export const GAP_RATIO: Record<GapKind, number> = { none: 0, thin: 0.005, thick: 0.012 }

export interface CollageStyle {
  filter: FilterId
  gap: GapKind
  frameColor: string
  watermark: boolean
}

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

/** Pixel-aligned cell rectangles for a square collage of side `size`. */
export function computeLayout(size: number, gap: GapKind): { gap: number; cells: Rect[] } {
  const g = Math.round(size * GAP_RATIO[gap])
  const cell = (size - 4 * g) / 3
  const edge = (k: number) => (g === 0 ? Math.round((k * size) / 3) : Math.round(g + k * (cell + g)))
  const end = (k: number) => (g === 0 ? Math.round(((k + 1) * size) / 3) : Math.round(g + k * (cell + g) + cell))
  const cells: Rect[] = []
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      const x = edge(c)
      const y = edge(r)
      cells.push({ x, y, w: end(c) - x, h: end(r) - y })
    }
  }
  return { gap: g, cells }
}

export const EMPTY_CELL_COLOR = '#F4E7E9'

function setSmoothing(ctx: CanvasRenderingContext2D) {
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
}

/**
 * Draw `shot` into `rect`. Large down-scales are done in steps of ≤2×,
 * which avoids aliasing in browsers whose "high" smoothing is a single bilinear pass.
 */
export function drawShot(ctx: CanvasRenderingContext2D, shot: Shot, rect: Rect): void {
  const { sx, sy, side } = cropRect(shot.width, shot.height, shot.crop)
  setSmoothing(ctx)
  let src: CanvasImageSource = shot.source
  let srcX = sx
  let srcY = sy
  let srcSide = side
  const target = Math.max(rect.w, rect.h)
  const temps: HTMLCanvasElement[] = []
  while (srcSide / 2 > target * 1.05) {
    const next = Math.ceil(srcSide / 2)
    const tmp = document.createElement('canvas')
    tmp.width = next
    tmp.height = next
    const tctx = tmp.getContext('2d')!
    setSmoothing(tctx)
    tctx.drawImage(src, srcX, srcY, srcSide, srcSide, 0, 0, next, next)
    temps.push(tmp)
    src = tmp
    srcX = 0
    srcY = 0
    srcSide = next
  }
  ctx.drawImage(src, srcX, srcY, srcSide, srcSide, rect.x, rect.y, rect.w, rect.h)
  // Release temporary backing stores right away (iOS has a tight total canvas memory budget).
  for (const c of temps) {
    c.width = 0
    c.height = 0
  }
}

/** Draw a cell (photo or placeholder) and apply the colour filter to that region only. */
export function drawCell(ctx: CanvasRenderingContext2D, shot: Shot | null, rect: Rect, filter: FilterId): void {
  if (!shot) {
    ctx.fillStyle = EMPTY_CELL_COLOR
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h)
    return
  }
  drawShot(ctx, shot, rect)
  filterRegion(ctx, filter, rect.x, rect.y, rect.w, rect.h)
}

export function heartPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number) {
  // A small heart of width ≈ s centred on (cx, cy)
  const h = s * 0.9
  ctx.beginPath()
  ctx.moveTo(cx, cy + h * 0.45)
  ctx.bezierCurveTo(cx - s * 0.7, cy - h * 0.05, cx - s * 0.35, cy - h * 0.65, cx, cy - h * 0.25)
  ctx.bezierCurveTo(cx + s * 0.35, cy - h * 0.65, cx + s * 0.7, cy - h * 0.05, cx, cy + h * 0.45)
  ctx.closePath()
}

export const WATERMARK_TEXT = 'Heart9'

/** Bottom-left watermark, like a photobooth stamp. */
export function drawWatermark(ctx: CanvasRenderingContext2D, size: number, gap: number): void {
  const fontPx = Math.max(12, Math.round(size * 0.03))
  const pad = gap + Math.round(size * 0.022)
  ctx.save()
  ctx.font = `700 ${fontPx}px -apple-system, BlinkMacSystemFont, "Segoe UI", "Apple SD Gothic Neo", "Noto Sans KR", Roboto, sans-serif`
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = 'rgba(255,255,255,0.95)'
  ctx.shadowColor = 'rgba(0,0,0,0.35)'
  ctx.shadowBlur = fontPx * 0.35
  ctx.shadowOffsetY = fontPx * 0.04
  const x = pad
  const y = size - pad
  ctx.fillText(WATERMARK_TEXT, x, y)
  const tw = ctx.measureText(WATERMARK_TEXT).width
  ctx.fillStyle = 'rgba(247,170,186,0.98)'
  heartPath(ctx, x + tw + fontPx * 0.62, y - fontPx * 0.36, fontPx * 0.78)
  ctx.fill()
  ctx.restore()
}

/** Compose the final collage into a new canvas of side `size`. */
export function composeCollage(shots: Shots, style: CollageStyle, size: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d', { willReadFrequently: style.filter !== 'original' })
  if (!ctx) throw new Error('Canvas 2D context unavailable')
  renderCollage(ctx, shots, style, size)
  return canvas
}

export function renderCollage(ctx: CanvasRenderingContext2D, shots: Shots, style: CollageStyle, size: number): void {
  const { gap, cells } = computeLayout(size, style.gap)
  ctx.fillStyle = style.frameColor
  ctx.fillRect(0, 0, size, size)
  cells.forEach((rect, i) => drawCell(ctx, shots[i] ?? null, rect, style.filter))
  if (style.watermark) drawWatermark(ctx, size, gap)
}
