/**
 * Cover-fit crop with zoom and pan.
 *
 * A crop is described in source-relative terms so it is resolution independent:
 *  - zoom ≥ 1: 1 = the largest centred square that fits the source
 *  - cx, cy ∈ [0,1]: centre of the visible square in source coordinates
 */
export interface Crop {
  zoom: number
  cx: number
  cy: number
}

export const MIN_ZOOM = 1
export const MAX_ZOOM = 4

export const DEFAULT_CROP: Crop = { zoom: 1, cx: 0.5, cy: 0.5 }

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** Size (in source px) of the visible square. */
export function cropSide(w: number, h: number, zoom: number): number {
  return Math.min(w, h) / clamp(zoom, MIN_ZOOM, MAX_ZOOM)
}

/** Keep the visible square fully inside the source. */
export function clampCrop(w: number, h: number, crop: Crop): Crop {
  const zoom = clamp(crop.zoom, MIN_ZOOM, MAX_ZOOM)
  const side = cropSide(w, h, zoom)
  const hx = side / 2 / w
  const hy = side / 2 / h
  return {
    zoom,
    cx: clamp(crop.cx, hx, 1 - hx),
    cy: clamp(crop.cy, hy, 1 - hy),
  }
}

/** Source rectangle to draw for a crop. */
export function cropRect(w: number, h: number, crop: Crop) {
  const c = clampCrop(w, h, crop)
  const side = cropSide(w, h, c.zoom)
  return { sx: c.cx * w - side / 2, sy: c.cy * h - side / 2, side }
}

/**
 * Pan by a drag delta expressed as a fraction of the cell size
 * (dragging right by 0.1 moves the picture right by 10% of the cell).
 */
export function panCrop(w: number, h: number, crop: Crop, dx: number, dy: number): Crop {
  const side = cropSide(w, h, crop.zoom)
  return clampCrop(w, h, {
    zoom: crop.zoom,
    cx: crop.cx - (dx * side) / w,
    cy: crop.cy - (dy * side) / h,
  })
}

/**
 * Zoom keeping the point under (fx, fy) – fractions of the cell, 0.5 = centre – fixed.
 */
export function zoomCrop(w: number, h: number, crop: Crop, zoom: number, fx = 0.5, fy = 0.5): Crop {
  const nz = clamp(zoom, MIN_ZOOM, MAX_ZOOM)
  const s0 = cropSide(w, h, crop.zoom)
  const s1 = cropSide(w, h, nz)
  // source point under the focus before zooming
  const px = crop.cx * w + (fx - 0.5) * s0
  const py = crop.cy * h + (fy - 0.5) * s0
  return clampCrop(w, h, {
    zoom: nz,
    cx: (px - (fx - 0.5) * s1) / w,
    cy: (py - (fy - 0.5) * s1) / h,
  })
}
