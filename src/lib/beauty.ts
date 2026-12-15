/**
 * Beauty retouching – pure pixel math (no DOM), so it is unit-testable.
 *
 *  1. Skin smoothing: edge-preserving blend toward a blurred copy, limited to
 *     skin-coloured pixels, plus a gentle brightening ("뽀샤시").
 *  2. Face reshaping from face landmarks: slimmer jaw/cheeks (local
 *     translation warps) and bigger eyes (local magnification).
 */

export interface Beauty {
  /** 0..1 skin smoothing + brightening */
  smooth: number
  /** 0..1 slimmer face (needs face landmarks) */
  slim: number
  /** 0..1 bigger eyes (needs face landmarks) */
  eyes: number
}

export const NO_BEAUTY: Beauty = { smooth: 0, slim: 0, eyes: 0 }

export const beautyKey = (b: Beauty) => `${b.smooth.toFixed(2)}-${b.slim.toFixed(2)}-${b.eyes.toFixed(2)}`
export const isNoBeauty = (b: Beauty) => b.smooth <= 0 && b.slim <= 0 && b.eyes <= 0
export const needsFaces = (b: Beauty) => b.slim > 0 || b.eyes > 0

export interface Pt {
  x: number
  y: number
}

/** One detected face: MediaPipe Face Mesh landmarks in pixel coordinates. */
export type FaceLandmarks = Pt[]

const smoothstep = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

/** Soft skin-likelihood (0..1) from a colour, using YCbCr ranges that cover all skin tones. */
export function skinProbability(r: number, g: number, b: number): number {
  const y = 0.299 * r + 0.587 * g + 0.114 * b
  const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b
  const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b
  const pCr = smoothstep(128, 138, cr) * (1 - smoothstep(170, 182, cr))
  const pCb = smoothstep(70, 80, cb) * (1 - smoothstep(124, 134, cb))
  const pY = smoothstep(35, 70, y)
  return pCr * pCb * pY
}

/**
 * Skin smoothing in place.
 * @param data   RGBA pixels to modify
 * @param blur   the same image, blurred (same size)
 * @param amount 0..1
 */
export function smoothSkin(data: Uint8ClampedArray, blur: Uint8ClampedArray, amount: number): void {
  if (amount <= 0) return
  const a = Math.min(1, amount)
  const strength = 0.9 * a
  const glow = 0.12 * a
  for (let i = 0; i < data.length; i += 4) {
    const br = blur[i]
    const bg = blur[i + 1]
    const bb = blur[i + 2]
    // decide "is skin" from the blurred colour: stable against noise and pores
    const skin = skinProbability(br, bg, bb)
    if (skin < 0.02) continue
    const r = data[i]
    const g = data[i + 1]
    const b = data[i + 2]
    // keep real detail (eyes, brows, lashes, lip line): big difference from the blur = edge
    const dy = Math.abs(0.299 * (r - br) + 0.587 * (g - bg) + 0.114 * (b - bb))
    const keep = smoothstep(10, 38, dy)
    const w = strength * skin * (1 - keep)
    let nr = r + (br - r) * w
    let ng = g + (bg - g) * w
    let nb = b + (bb - b) * w
    // brighten skin, but not dark details like pupils and lashes
    const lift = glow * skin * (1 - keep)
    nr += (255 - nr) * lift
    ng += (255 - ng) * lift
    nb += (255 - nb) * lift
    data[i] = nr
    data[i + 1] = ng
    data[i + 2] = nb
  }
}

/** Blur strength for smoothing: tied to face size when known, else to image size. */
export function blurFactor(w: number, h: number, faces: FaceLandmarks[]): number {
  let ref = Math.min(w, h) / 3
  if (faces.length) ref = Math.max(...faces.map(faceWidth))
  // roughly 1/60 of a face width, as a power of two for clean canvas downscaling
  const f = ref / 60
  return Math.min(32, Math.max(2, 2 ** Math.round(Math.log2(Math.max(2, f)))))
}

// ---------------------------------------------------------------------------
// Face reshaping

/** MediaPipe Face Mesh indices used here. */
export const LM = {
  noseTip: 1,
  forehead: 10,
  chin: 152,
  cheekL: 234,
  cheekR: 454,
  eyeL: [33, 133] as const, // outer, inner corner
  eyeR: [263, 362] as const,
  /** jaw/lower cheek points, both sides */
  jaw: [132, 58, 172, 136, 150, 149, 176, 361, 288, 397, 365, 379, 378, 400],
}

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y)
const mid = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })

export function faceWidth(f: FaceLandmarks): number {
  return dist(f[LM.cheekL], f[LM.cheekR])
}

/** Closest point to p on the line through a and b. */
function projectOnLine(p: Pt, a: Pt, b: Pt): Pt {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len2 = dx * dx + dy * dy || 1
  const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2
  return { x: a.x + t * dx, y: a.y + t * dy }
}

export interface Translation {
  c: Pt
  m: Pt
  r: number
}
export interface Magnify {
  c: Pt
  r: number
  a: number
}

export interface WarpPlan {
  moves: Translation[]
  magnify: Magnify[]
}

/** Turn landmarks + settings into warp primitives. */
export function planWarp(faces: FaceLandmarks[], b: Beauty): WarpPlan {
  const moves: Translation[] = []
  const magnify: Magnify[] = []
  for (const f of faces) {
    if (f.length < 455) continue
    const W = faceWidth(f)
    if (W < 8) continue
    if (b.slim > 0) {
      // One smooth pull per side (centroid of that side's jaw points). Summing many
      // small overlapping warps folds the image, so keep it to a single large one.
      const top = f[LM.forehead]
      const bottom = f[LM.chin]
      const half = LM.jaw.length / 2
      for (const side of [LM.jaw.slice(0, half), LM.jaw.slice(half)]) {
        const p = {
          x: side.reduce((a, i) => a + f[i].x, 0) / side.length,
          y: side.reduce((a, i) => a + f[i].y, 0) / side.length,
        }
        const q = projectOnLine(p, top, bottom)
        const k = 0.2 * b.slim
        moves.push({ c: p, m: { x: (q.x - p.x) * k, y: (q.y - p.y) * k }, r: 0.45 * W })
      }
    }
    if (b.eyes > 0) {
      for (const [o, i] of [LM.eyeL, LM.eyeR]) {
        const ew = dist(f[o], f[i])
        magnify.push({ c: mid(f[o], f[i]), r: ew * 1.15, a: 0.2 * b.eyes })
      }
    }
  }
  return { moves, magnify }
}

/** Inverse displacement at (x, y): where to sample the source from. */
export function sourcePoint(x: number, y: number, plan: WarpPlan): Pt {
  let dx = 0
  let dy = 0
  for (const { c, m, r } of plan.moves) {
    const ex = x - c.x
    const ey = y - c.y
    const d2 = ex * ex + ey * ey
    const r2 = r * r
    if (d2 >= r2) continue
    // Smooth falloff (1 - d²/r²)²: its steepest slope is ≈1.54/r, so with |m| < r/2
    // the mapping can never fold.
    const t = 1 - d2 / r2
    const k = t * t
    dx -= k * m.x
    dy -= k * m.y
  }
  for (const { c, r, a } of plan.magnify) {
    const ex = x - c.x
    const ey = y - c.y
    const d2 = ex * ex + ey * ey
    const r2 = r * r
    if (d2 >= r2) continue
    const k = a * (1 - d2 / r2)
    dx -= ex * k
    dy -= ey * k
  }
  return { x: x + dx, y: y + dy }
}

/** Bounding box (clipped to the image) of all pixels a plan can move. */
export function planBounds(plan: WarpPlan, w: number, h: number) {
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  for (const { c, r } of [...plan.moves, ...plan.magnify]) {
    x0 = Math.min(x0, c.x - r)
    y0 = Math.min(y0, c.y - r)
    x1 = Math.max(x1, c.x + r)
    y1 = Math.max(y1, c.y + r)
  }
  if (x0 === Infinity) return null
  return {
    x0: Math.max(0, Math.floor(x0)),
    y0: Math.max(0, Math.floor(y0)),
    x1: Math.min(w - 1, Math.ceil(x1)),
    y1: Math.min(h - 1, Math.ceil(y1)),
  }
}

/** Apply the face warp in place (bilinear sampling from an untouched copy). */
export function warpFaces(data: Uint8ClampedArray, w: number, h: number, faces: FaceLandmarks[], b: Beauty): boolean {
  const plan = planWarp(faces, b)
  const box = planBounds(plan, w, h)
  if (!box) return false
  const src = data.slice()
  for (let y = box.y0; y <= box.y1; y++) {
    for (let x = box.x0; x <= box.x1; x++) {
      const s = sourcePoint(x + 0.5, y + 0.5, plan)
      const sx = Math.min(w - 1.001, Math.max(0, s.x - 0.5))
      const sy = Math.min(h - 1.001, Math.max(0, s.y - 0.5))
      if (Math.abs(sx - x) < 1e-3 && Math.abs(sy - y) < 1e-3) continue
      const ix = Math.floor(sx)
      const iy = Math.floor(sy)
      const fx = sx - ix
      const fy = sy - iy
      const i00 = (iy * w + ix) * 4
      const i10 = i00 + 4
      const i01 = i00 + w * 4
      const i11 = i01 + 4
      const o = (y * w + x) * 4
      for (let ch = 0; ch < 4; ch++) {
        const top = src[i00 + ch] + (src[i10 + ch] - src[i00 + ch]) * fx
        const bot = src[i01 + ch] + (src[i11 + ch] - src[i01 + ch]) * fx
        data[o + ch] = top + (bot - top) * fy
      }
    }
  }
  return true
}
