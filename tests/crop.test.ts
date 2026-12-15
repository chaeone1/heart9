import { describe, expect, it } from 'vitest'
import { DEFAULT_CROP, clampCrop, cropRect, panCrop, zoomCrop } from '../src/lib/crop'

describe('crop', () => {
  it('default crop is the centred largest square (cover fit)', () => {
    expect(cropRect(1600, 1200, DEFAULT_CROP)).toEqual({ sx: 200, sy: 0, side: 1200 })
    expect(cropRect(1000, 1000, DEFAULT_CROP)).toEqual({ sx: 0, sy: 0, side: 1000 })
  })

  it('never shows outside the source', () => {
    const c = clampCrop(1600, 1200, { zoom: 1, cx: 0, cy: 1 })
    const r = cropRect(1600, 1200, c)
    expect(r.sx).toBe(0)
    expect(r.sy).toBe(0)
    const far = cropRect(1600, 1200, { zoom: 2, cx: 5, cy: -5 })
    expect(far.sx + far.side).toBeCloseTo(1600)
    expect(far.sy).toBeCloseTo(0)
  })

  it('dragging right moves the picture right (window moves left)', () => {
    const c = panCrop(2000, 1000, { zoom: 1, cx: 0.5, cy: 0.5 }, 0.1, 0)
    expect(c.cx).toBeLessThan(0.5)
    // 10% of a 1000px window = 100px = 0.05 of the 2000px width
    expect(c.cx).toBeCloseTo(0.45)
  })

  it('zooming keeps the focus point fixed', () => {
    const w = 1000
    const h = 1000
    const start = { zoom: 1, cx: 0.5, cy: 0.5 }
    const z = zoomCrop(w, h, start, 2, 0.25, 0.25)
    // the source point under the focus before = 250,250 ; after it must be the same
    const r = cropRect(w, h, z)
    expect(r.sx + 0.25 * r.side).toBeCloseTo(250)
    expect(r.sy + 0.25 * r.side).toBeCloseTo(250)
    expect(z.zoom).toBe(2)
  })

  it('clamps zoom to the allowed range', () => {
    expect(zoomCrop(100, 100, DEFAULT_CROP, 0.2).zoom).toBe(1)
    expect(zoomCrop(100, 100, DEFAULT_CROP, 99).zoom).toBe(4)
  })
})
