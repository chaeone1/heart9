import { describe, expect, it } from 'vitest'
import {
  BAND_WIDTH,
  BIG_HEART_PATH,
  CELL_GUIDES,
  MINI_BAND_WIDTH,
  MINI_HEART_PATH,
  cellOfPoint,
  firstEmptyIndex,
  nextEmptyIndex,
  samplePath,
} from '../src/lib/heartGuide'

const big = samplePath(BIG_HEART_PATH)
const mini = samplePath(MINI_HEART_PATH)

const distTo = (pts: { x: number; y: number }[], p: { x: number; y: number }) =>
  Math.min(...pts.map((q) => Math.hypot(q.x - p.x, q.y - p.y)))

describe('big heart guide', () => {
  it('passes through all 8 outer cells and never through the centre cell', () => {
    const cells = new Set(big.map(cellOfPoint))
    expect([...cells].sort()).toEqual([0, 1, 2, 3, 5, 6, 7, 8])
  })

  it('is continuous: consecutive samples are close together (no jumps at cell borders)', () => {
    for (let i = 1; i < big.length; i++) {
      expect(Math.hypot(big[i].x - big[i - 1].x, big[i].y - big[i - 1].y)).toBeLessThan(2)
    }
  })

  it('stays inside the board with room for the hand band', () => {
    for (const p of big) {
      expect(p.x).toBeGreaterThanOrEqual(BAND_WIDTH / 2 - 2)
      expect(p.x).toBeLessThanOrEqual(300 - BAND_WIDTH / 2 + 2)
      expect(p.y).toBeGreaterThanOrEqual(BAND_WIDTH / 2 - 2)
      expect(p.y).toBeLessThanOrEqual(300 - BAND_WIDTH / 2 + 2)
    }
  })

  it('is left-right symmetric', () => {
    for (const p of big.filter((_, i) => i % 25 === 0)) {
      expect(distTo(big, { x: 300 - p.x, y: p.y })).toBeLessThan(1.5)
    }
  })

  it('mini heart fits entirely in the centre cell', () => {
    for (const p of mini) expect(cellOfPoint(p)).toBe(4)
  })

  it('every fingertip marker lies in its own cell and on its guide band', () => {
    for (const g of CELL_GUIDES) {
      const pts = g.paths[0] === 'mini' ? mini : big
      const band = g.paths[0] === 'mini' ? MINI_BAND_WIDTH : BAND_WIDTH
      for (const f of g.fingertips) {
        expect(cellOfPoint(f)).toBe(g.index)
        expect(distTo(pts, f)).toBeLessThan(band / 2)
      }
    }
  })
})

describe('cell order helpers', () => {
  it('finds the next empty cell, wrapping around', () => {
    const f = [true, true, false, true, true, true, true, true, false]
    expect(nextEmptyIndex(f, 0)).toBe(2)
    expect(nextEmptyIndex(f, 2)).toBe(8)
    expect(nextEmptyIndex(f, 8)).toBe(2)
    expect(nextEmptyIndex(Array(9).fill(true), 3)).toBe(-1)
    expect(firstEmptyIndex(f)).toBe(2)
  })
})
