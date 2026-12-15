import { describe, expect, it } from 'vitest'
import { computeLayout } from '../src/lib/compose'

describe('collage layout', () => {
  it.each([3600, 2700, 1800, 1000, 999])('no gap: cells tile %ipx exactly', (size) => {
    const { cells } = computeLayout(size, 'none')
    expect(cells[0].x).toBe(0)
    expect(cells[8].x + cells[8].w).toBe(size)
    expect(cells[8].y + cells[8].h).toBe(size)
    // neighbours touch: no seam, no overlap
    expect(cells[1].x).toBe(cells[0].x + cells[0].w)
    expect(cells[3].y).toBe(cells[0].y + cells[0].h)
  })

  it('thin gap: equal gaps, cells nearly equal', () => {
    const { gap, cells } = computeLayout(3600, 'thin')
    expect(gap).toBe(18)
    expect(cells[0].x).toBe(18)
    expect(cells[1].x - (cells[0].x + cells[0].w)).toBe(18)
    expect(3600 - (cells[2].x + cells[2].w)).toBe(18)
    const widths = cells.map((c) => c.w)
    expect(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(1)
  })
})
