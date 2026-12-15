import { blurFactor, smoothSkin, warpFaces, type Beauty, type FaceLandmarks } from './beauty'
import type { Shot } from './shot'

/** Blurred copy via repeated 2× canvas downscaling (GPU-fast, works in every browser). */
function blurredPixels(src: HTMLCanvasElement, factor: number): Uint8ClampedArray {
  const w = src.width
  const h = src.height
  let cur: HTMLCanvasElement = src
  let cw = w
  let ch = h
  const temps: HTMLCanvasElement[] = []
  for (let f = 1; f < factor; f *= 2) {
    const nw = Math.max(1, Math.round(cw / 2))
    const nh = Math.max(1, Math.round(ch / 2))
    const c = document.createElement('canvas')
    c.width = nw
    c.height = nh
    const ctx = c.getContext('2d')!
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(cur, 0, 0, nw, nh)
    temps.push(c)
    cur = c
    cw = nw
    ch = nh
  }
  const out = document.createElement('canvas')
  out.width = w
  out.height = h
  const octx = out.getContext('2d', { willReadFrequently: true })!
  octx.imageSmoothingEnabled = true
  octx.imageSmoothingQuality = 'high'
  octx.drawImage(cur, 0, 0, w, h)
  const data = octx.getImageData(0, 0, w, h).data
  for (const c of [...temps, out]) {
    c.width = 0
    c.height = 0
  }
  return data
}

export interface RetouchResult {
  canvas: HTMLCanvasElement
  /** false when face reshaping was requested but no face was found */
  faceApplied: boolean
}

/** Produce a retouched copy of a shot's full-resolution source. */
export function retouchSource(shot: Shot, beauty: Beauty, faces: FaceLandmarks[]): RetouchResult {
  const { width: w, height: h } = shot.source
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(shot.source, 0, 0)
  const img = ctx.getImageData(0, 0, w, h)

  let faceApplied = true
  if (beauty.slim > 0 || beauty.eyes > 0) faceApplied = warpFaces(img.data, w, h, faces, beauty)

  if (beauty.smooth > 0) {
    ctx.putImageData(img, 0, 0)
    const blur = blurredPixels(canvas, blurFactor(w, h, faces))
    smoothSkin(img.data, blur, beauty.smooth)
  }
  ctx.putImageData(img, 0, 0)
  return { canvas, faceApplied }
}
