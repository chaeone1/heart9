/**
 * Heart guide geometry.
 *
 * The whole 3×3 collage is modelled as a 300×300 square. A single big heart
 * path is drawn in that space; each cell only shows its own 100×100 window of
 * it (via the SVG viewBox). Because every cell slices the same path, the hand
 * lines meet exactly at the cell borders and the 9 photos form one heart.
 *
 * Coordinates are in "output" space: what you see in the preview is what is
 * saved (mirroring is applied to the captured pixels as well), so the guide
 * never needs to be flipped.
 */

export const GRID = 3
export const CELL = 100
export const BOARD = GRID * CELL

/** The big heart that runs through cells 1–4 and 6–9 (cell 5 stays inside it). */
export const BIG_HEART_PATH =
  'M150,282 C95,230 18,175 18,105 C18,50 55,22 92,22 C120,22 140,40 150,72 ' +
  'C160,40 180,22 208,22 C245,22 282,50 282,105 C282,175 205,230 150,282 Z'

/** The finger heart in the centre cell, framing the face. */
export const MINI_HEART_PATH =
  'M150,190 C128,172 108,158 108,136 C108,121 119,111 131,111 C141,111 147,117 150,126 ' +
  'C153,117 159,111 169,111 C181,111 192,121 192,136 C192,158 172,172 150,190 Z'

/** Width of the "put your hand here" band, in board units (≈20% of a cell). */
export const BAND_WIDTH = 20
export const MINI_BAND_WIDTH = 13

export interface Point {
  x: number
  y: number
}

export interface CellGuide {
  index: number
  row: number
  col: number
  /** How many hands appear in this cell. */
  hands: 1 | 2
  /** Where the fingertips should end up (board coordinates). */
  fingertips: Point[]
  /** Which path(s) this cell shows. */
  paths: ('big' | 'mini')[]
}

const FINGERTIPS: Point[][] = [
  [{ x: 92, y: 23 }], // 1 – upper-left lobe, fingertips toward the top-right corner
  [{ x: 150, y: 70 }], // 2 – the dip: both hands meet in the middle
  [{ x: 208, y: 23 }], // 3 – mirror of 1
  [{ x: 19, y: 110 }], // 4 – left side, fingertips up
  [{ x: 150, y: 124 }], // 5 – finger heart (fingertips at the top dip)
  [{ x: 281, y: 110 }], // 6 – mirror of 4
  [{ x: 66, y: 204 }], // 7 – short diagonal in the top-right corner
  [
    { x: 104, y: 239 },
    { x: 196, y: 239 },
  ], // 8 – the point: wrists together, fingertips out
  [{ x: 234, y: 204 }], // 9 – mirror of 7
]

const HANDS: (1 | 2)[] = [1, 2, 1, 1, 2, 1, 1, 2, 1]

export const CELL_GUIDES: CellGuide[] = Array.from({ length: 9 }, (_, index) => ({
  index,
  row: Math.floor(index / GRID),
  col: index % GRID,
  hands: HANDS[index],
  fingertips: FINGERTIPS[index],
  paths: index === 4 ? ['mini'] : ['big'],
}))

/** SVG viewBox for one cell. A small margin lets thick strokes bleed into the edge. */
export function cellViewBox(index: number): string {
  const { row, col } = CELL_GUIDES[index]
  return `${col * CELL} ${row * CELL} ${CELL} ${CELL}`
}

export function cellRectOnBoard(index: number) {
  const { row, col } = CELL_GUIDES[index]
  return { x: col * CELL, y: row * CELL, w: CELL, h: CELL }
}

/** Index of the next empty cell after `from` (wrapping), or -1 when all are filled. */
export function nextEmptyIndex(filled: boolean[], from: number): number {
  for (let step = 1; step <= filled.length; step++) {
    const i = (from + step) % filled.length
    if (!filled[i]) return i
  }
  return -1
}

/** First empty cell (in order 1→9), or -1. */
export function firstEmptyIndex(filled: boolean[]): number {
  return filled.findIndex((f) => !f)
}

// ---------------------------------------------------------------------------
// Path sampling (used by tests to prove continuity and by nothing at runtime).

type Seg = [Point, Point, Point, Point]

function parseCubicPath(d: string): Seg[] {
  const nums = d.match(/-?\d+(\.\d+)?/g)!.map(Number)
  const segs: Seg[] = []
  let cur: Point = { x: nums[0], y: nums[1] }
  for (let i = 2; i + 5 < nums.length; i += 6) {
    const p1 = { x: nums[i], y: nums[i + 1] }
    const p2 = { x: nums[i + 2], y: nums[i + 3] }
    const p3 = { x: nums[i + 4], y: nums[i + 5] }
    segs.push([cur, p1, p2, p3])
    cur = p3
  }
  return segs
}

function cubic(s: Seg, t: number): Point {
  const u = 1 - t
  const a = u * u * u
  const b = 3 * u * u * t
  const c = 3 * u * t * t
  const d = t * t * t
  return {
    x: a * s[0].x + b * s[1].x + c * s[2].x + d * s[3].x,
    y: a * s[0].y + b * s[1].y + c * s[2].y + d * s[3].y,
  }
}

export function samplePath(d: string, perSegment = 200): Point[] {
  const out: Point[] = []
  for (const s of parseCubicPath(d)) {
    for (let i = 0; i < perSegment; i++) out.push(cubic(s, i / perSegment))
  }
  return out
}

export function cellOfPoint(p: Point): number {
  const col = Math.min(GRID - 1, Math.max(0, Math.floor(p.x / CELL)))
  const row = Math.min(GRID - 1, Math.max(0, Math.floor(p.y / CELL)))
  return row * GRID + col
}
