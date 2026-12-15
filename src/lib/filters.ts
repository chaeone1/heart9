/**
 * Colour filters implemented as 4×5 colour matrices applied per pixel.
 * (CanvasRenderingContext2D.filter is not available in iOS Safari, so we
 * cannot rely on CSS filters when drawing to canvas.)
 *
 * Matrix layout (row-major, like SVG feColorMatrix), offsets in 0–255:
 *   R' = m0 R + m1 G + m2 B + m3 A + m4
 *   G' = m5 R + …                    m9
 *   B' = m10 R + …                   m14
 *   A' = m15 R + …                   m19
 */
export type Matrix = number[]

export const FILTER_IDS = ['original', 'cream', 'peach', 'warm', 'cool', 'film', 'bright', 'mono'] as const
export type FilterId = (typeof FILTER_IDS)[number]

export const IDENTITY: Matrix = [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0]

/** a ∘ b : apply b first, then a. */
export function multiply(a: Matrix, b: Matrix): Matrix {
  const out = new Array<number>(20).fill(0)
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 5; c++) {
      let v = c === 4 ? a[r * 5 + 4] : 0
      for (let k = 0; k < 4; k++) v += a[r * 5 + k] * b[k * 5 + c]
      out[r * 5 + c] = v
    }
  }
  return out
}

export function chain(...ms: Matrix[]): Matrix {
  // chain(a, b, c) applies a, then b, then c
  return ms.reduce((acc, m) => multiply(m, acc), IDENTITY)
}

export function saturation(s: number): Matrix {
  const lr = 0.2126
  const lg = 0.7152
  const lb = 0.0722
  const sr = (1 - s) * lr
  const sg = (1 - s) * lg
  const sb = (1 - s) * lb
  return [sr + s, sg, sb, 0, 0, sr, sg + s, sb, 0, 0, sr, sg, sb + s, 0, 0, 0, 0, 0, 1, 0]
}

export function brightness(b: number): Matrix {
  return [b, 0, 0, 0, 0, 0, b, 0, 0, 0, 0, 0, b, 0, 0, 0, 0, 0, 1, 0]
}

export function contrast(c: number): Matrix {
  const o = 128 * (1 - c)
  return [c, 0, 0, 0, o, 0, c, 0, 0, o, 0, 0, c, 0, o, 0, 0, 0, 1, 0]
}

/** Per-channel gain and offset. */
export function tint(r: number, g: number, b: number, or = 0, og = 0, ob = 0): Matrix {
  return [r, 0, 0, 0, or, 0, g, 0, 0, og, 0, 0, b, 0, ob, 0, 0, 0, 1, 0]
}

/** Lift the blacks (faded / matte look). */
export function fade(amount: number): Matrix {
  const k = 1 - amount
  const o = 255 * amount
  return tint(k, k, k, o, o, o)
}

export const FILTERS: Record<FilterId, Matrix> = {
  original: IDENTITY,
  cream: chain(saturation(0.9), fade(0.06), tint(1.04, 1.0, 0.93, 6, 3, 0), contrast(0.97)),
  peach: chain(saturation(0.95), tint(1.05, 0.97, 0.98, 10, 2, 6), fade(0.04)),
  warm: chain(tint(1.08, 1.01, 0.9), saturation(1.05)),
  cool: chain(tint(0.93, 1.0, 1.08, 0, 2, 6), saturation(0.95)),
  film: chain(saturation(0.78), contrast(0.92), fade(0.08), tint(1.03, 1.0, 0.95, 4, 2, 0)),
  bright: chain(brightness(1.1), contrast(0.95), saturation(1.03), fade(0.02)),
  mono: chain(saturation(0), contrast(1.08), tint(1, 1, 1, 4, 3, 2)),
}

export function isIdentity(m: Matrix): boolean {
  return m.every((v, i) => Math.abs(v - IDENTITY[i]) < 1e-9)
}

/** Apply a matrix to RGBA pixel data in place. Alpha is left untouched. */
export function applyMatrix(data: Uint8ClampedArray, m: Matrix): void {
  if (isIdentity(m)) return
  const [a0, a1, a2, , a4, b0, b1, b2, , b4, c0, c1, c2, , c4] = m
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i]
    const g = data[i + 1]
    const b = data[i + 2]
    // Uint8ClampedArray rounds and clamps on assignment.
    data[i] = a0 * r + a1 * g + a2 * b + a4
    data[i + 1] = b0 * r + b1 * g + b2 * b + b4
    data[i + 2] = c0 * r + c1 * g + c2 * b + c4
  }
}

/** Apply a named filter to a region of a 2D context. */
export function filterRegion(
  ctx: CanvasRenderingContext2D,
  filter: FilterId,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  const m = FILTERS[filter]
  if (!m || isIdentity(m) || w <= 0 || h <= 0) return
  const img = ctx.getImageData(x, y, w, h)
  applyMatrix(img.data, m)
  ctx.putImageData(img, x, y)
}
