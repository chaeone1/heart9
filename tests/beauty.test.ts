import { describe, expect, it } from 'vitest'
import {
  LM,
  NO_BEAUTY,
  blurFactor,
  planBounds,
  planWarp,
  skinProbability,
  smoothSkin,
  sourcePoint,
  warpFaces,
  type FaceLandmarks,
} from '../src/lib/beauty'

/** A fake 478-point face centred at (cx, cy) with width W. */
function fakeFace(cx: number, cy: number, W: number): FaceLandmarks {
  const f = Array.from({ length: 478 }, () => ({ x: cx, y: cy }))
  f[LM.cheekL] = { x: cx - W / 2, y: cy }
  f[LM.cheekR] = { x: cx + W / 2, y: cy }
  f[LM.forehead] = { x: cx, y: cy - W * 0.6 }
  f[LM.chin] = { x: cx, y: cy + W * 0.65 }
  f[LM.eyeL[0]] = { x: cx - W * 0.32, y: cy - W * 0.12 }
  f[LM.eyeL[1]] = { x: cx - W * 0.12, y: cy - W * 0.12 }
  f[LM.eyeR[0]] = { x: cx + W * 0.32, y: cy - W * 0.12 }
  f[LM.eyeR[1]] = { x: cx + W * 0.12, y: cy - W * 0.12 }
  LM.jaw.forEach((idx, k) => {
    const left = k < 7
    const t = (k % 7) / 6
    f[idx] = { x: cx + (left ? -1 : 1) * W * (0.48 - 0.3 * t), y: cy + W * (0.15 + 0.4 * t) }
  })
  return f
}

describe('skin detection', () => {
  it.each([
    ['light', [233, 196, 176]],
    ['medium', [198, 145, 110]],
    ['deep', [120, 80, 60]],
  ])('detects %s skin', (_, [r, g, b]) => {
    expect(skinProbability(r, g, b)).toBeGreaterThan(0.5)
  })
  it.each([
    ['sky', [120, 170, 230]],
    ['grass', [60, 160, 60]],
    ['grey wall', [128, 128, 128]],
    ['black', [10, 10, 10]],
  ])('ignores %s', (_, [r, g, b]) => {
    expect(skinProbability(r, g, b)).toBeLessThan(0.1)
  })
})

describe('skin smoothing', () => {
  it('pulls skin noise toward the blur and brightens, leaves non-skin alone', () => {
    const data = new Uint8ClampedArray([205, 150, 118, 255, 60, 160, 60, 255])
    const blur = new Uint8ClampedArray([198, 145, 110, 255, 70, 150, 70, 255])
    smoothSkin(data, blur, 1)
    expect(Math.abs(data[0] - 198)).toBeLessThan(Math.abs(205 - 198) + 12) // moved toward blur, plus glow
    expect(data[1]).toBeGreaterThan(145) // brightened
    expect([...data.slice(4)]).toEqual([60, 160, 60, 255]) // grass untouched
  })

  it('keeps strong detail (edges) on skin', () => {
    const data = new Uint8ClampedArray([60, 40, 30, 255]) // dark eyelash pixel
    const blur = new Uint8ClampedArray([198, 145, 110, 255]) // surrounded by skin
    smoothSkin(data, blur, 1)
    expect(data[0]).toBeLessThan(80)
  })

  it('amount 0 is a no-op', () => {
    const data = new Uint8ClampedArray([205, 150, 118, 255])
    smoothSkin(data, new Uint8ClampedArray([1, 1, 1, 255]), 0)
    expect([...data]).toEqual([205, 150, 118, 255])
  })

  it('blur size follows face size', () => {
    expect(blurFactor(1600, 1600, [fakeFace(800, 800, 480)])).toBe(8)
    expect(blurFactor(1600, 1600, [fakeFace(800, 800, 240)])).toBe(4)
    expect(blurFactor(1600, 1600, [])).toBe(8)
  })
})

describe('face reshaping', () => {
  const face = fakeFace(500, 500, 400)

  it('no settings or no faces -> no warp', () => {
    expect(planBounds(planWarp([face], NO_BEAUTY), 1000, 1000)).toBeNull()
    const d = new Uint8ClampedArray(4 * 100)
    expect(warpFaces(d, 10, 10, [], { smooth: 0, slim: 1, eyes: 1 })).toBe(false)
  })

  it('bigger eyes: pixels near the eye sample closer to its centre (magnify)', () => {
    const plan = planWarp([face], { smooth: 0, slim: 0, eyes: 1 })
    const c = { x: 500 - 400 * 0.22, y: 500 - 48 }
    const p = { x: c.x + 20, y: c.y }
    const s = sourcePoint(p.x, p.y, plan)
    expect(s.x).toBeLessThan(p.x)
    expect(s.x).toBeGreaterThan(c.x)
    // the centre itself does not move
    const s0 = sourcePoint(c.x, c.y, plan)
    expect(s0.x).toBeCloseTo(c.x)
  })

  it('slimmer face: jaw content moves inward (sampled from further out)', () => {
    const plan = planWarp([face], { smooth: 0, slim: 1, eyes: 0 })
    const [left, right] = plan.moves
    const s = sourcePoint(left.c.x, left.c.y, plan)
    expect(s.x).toBeLessThan(left.c.x) // left side: source is to the left (outside)
    const r = sourcePoint(right.c.x, right.c.y, plan)
    expect(r.x).toBeGreaterThan(right.c.x)
    // far away pixels are untouched
    const far = sourcePoint(20, 20, plan)
    expect(far).toEqual({ x: 20, y: 20 })
  })

  it.each([
    [1, 1],
    [1, 0],
    [0, 1],
  ])('never folds the image (slim %d, eyes %d): the mapping keeps a positive Jacobian', (slim, eyes) => {
    const plan = planWarp([face], { smooth: 0, slim, eyes })
    const box = planBounds(plan, 1000, 1000)!
    const h = 0.5
    let worst = Infinity
    for (let y = box.y0; y <= box.y1; y += 3) {
      for (let x = box.x0; x <= box.x1; x += 3) {
        const a = sourcePoint(x + h, y, plan)
        const b = sourcePoint(x - h, y, plan)
        const c = sourcePoint(x, y + h, plan)
        const d = sourcePoint(x, y - h, plan)
        const jxx = (a.x - b.x) / (2 * h)
        const jxy = (c.x - d.x) / (2 * h)
        const jyx = (a.y - b.y) / (2 * h)
        const jyy = (c.y - d.y) / (2 * h)
        worst = Math.min(worst, jxx * jyy - jxy * jyx)
      }
    }
    expect(worst).toBeGreaterThan(0.3)
  })

  it('slimming moves the jaw by a modest amount (≤ 8% of face width)', () => {
    const plan = planWarp([face], { smooth: 0, slim: 1, eyes: 0 })
    for (const m of plan.moves) expect(Math.hypot(m.m.x, m.m.y)).toBeLessThan(0.08 * 400)
  })

  it('warp keeps alpha and only changes the face region', () => {
    const w = 200
    const h = 200
    const d = new Uint8ClampedArray(w * h * 4)
    for (let i = 0; i < d.length; i += 4) {
      d[i] = (i / 4) % w
      d[i + 1] = Math.floor(i / 4 / w)
      d[i + 2] = 90
      d[i + 3] = 255
    }
    const before = d.slice()
    expect(warpFaces(d, w, h, [fakeFace(100, 100, 80)], { smooth: 0, slim: 1, eyes: 1 })).toBe(true)
    expect(d[3]).toBe(255)
    expect(d[0 + 0]).toBe(before[0]) // corner untouched
    let changed = 0
    for (let i = 0; i < d.length; i++) if (d[i] !== before[i]) changed++
    expect(changed).toBeGreaterThan(0)
  })
})
