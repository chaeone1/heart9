import { describe, expect, it } from 'vitest'
import { FILTERS, FILTER_IDS, IDENTITY, applyMatrix, brightness, chain, isIdentity, saturation, tint } from '../src/lib/filters'

const px = (r: number, g: number, b: number) => new Uint8ClampedArray([r, g, b, 255])

describe('colour filters', () => {
  it('original is a no-op', () => {
    const d = px(10, 120, 240)
    applyMatrix(d, FILTERS.original)
    expect([...d]).toEqual([10, 120, 240, 255])
  })

  it('mono produces neutral greys', () => {
    const d = px(200, 40, 90)
    applyMatrix(d, FILTERS.mono)
    expect(Math.abs(d[0] - d[1])).toBeLessThanOrEqual(2)
    expect(Math.abs(d[1] - d[2])).toBeLessThanOrEqual(2)
  })

  it('warm pushes red up and blue down', () => {
    const d = px(128, 128, 128)
    applyMatrix(d, FILTERS.warm)
    expect(d[0]).toBeGreaterThan(d[2])
  })

  it('keeps alpha and clamps to 0..255', () => {
    const d = new Uint8ClampedArray([255, 255, 255, 77, 0, 0, 0, 200])
    applyMatrix(d, FILTERS.bright)
    expect(d[3]).toBe(77)
    expect(d[7]).toBe(200)
    expect(Math.max(...d)).toBeLessThanOrEqual(255)
  })

  it('every filter is defined and only original is identity', () => {
    for (const id of FILTER_IDS) {
      expect(FILTERS[id]).toHaveLength(20)
      expect(isIdentity(FILTERS[id])).toBe(id === 'original')
    }
  })

  it('chain applies matrices in order', () => {
    // offset 10 then ×2 = 2x + 20 ; ×2 then offset 10 = 2x + 10
    const a = px(50, 50, 50)
    applyMatrix(a, chain(tint(1, 1, 1, 10, 10, 10), brightness(2)))
    expect(a[0]).toBe(120)
    const b = px(50, 50, 50)
    applyMatrix(b, chain(brightness(2), tint(1, 1, 1, 10, 10, 10)))
    expect(b[0]).toBe(110)
    expect(isIdentity(chain(saturation(0.5), saturation(2)))).toBe(true)
    expect(chain()).toEqual(IDENTITY)
  })
})
